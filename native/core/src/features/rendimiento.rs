//! Equivale a src/shared/rendimiento-core.ts: de los perfiles de la Configuración a los límites del Job Object de
//! las terminales, y el script de PowerShell (src/main/rendimiento-script.ts) que arma el Job. Correrlo queda del lado de
//! la cáscara; acá solo van las decisiones y el formato de lo que se intercambia.
use crate::features::proceso::Salida;
use crate::perfiles_core::es_blanco_js;
use base64::Engine;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PerfilRendimiento {
    pub ram_mb: u64,
    pub nucleos: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RendimientoSettings {
    pub enchufada: PerfilRendimiento,
    pub bateria: PerfilRendimiento,
    pub bateria_distinta: bool,
}

impl RendimientoSettings {
    /// Desde `settings.rendimiento`, que ya viene validado por el modelo de ajustes: lo que falte es «sin límite».
    pub fn desde_json(v: &Value) -> RendimientoSettings {
        let numero = |v: &Value| v.as_f64().filter(|n| n.is_finite() && *n > 0.0).map_or(0, |n| n as u64);
        let perfil = |p: &Value| PerfilRendimiento { ram_mb: numero(&p["ramMB"]), nucleos: numero(&p["nucleos"]) };
        RendimientoSettings { enchufada: perfil(&v["enchufada"]), bateria: perfil(&v["bateria"]), bateria_distinta: v["bateriaDistinta"].as_bool().unwrap_or(false) }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limites {
    /// 0 = sin límite.
    #[serde(rename = "ramMB")]
    pub ram_mb: u64,
    /// Núcleos que quedan habilitados (siempre al menos 1).
    pub nucleos: u64,
    /// Máscara de afinidad en decimal: los primeros `nucleos` procesadores lógicos.
    pub afinidad: String,
}

/// Windows asigna afinidad por grupos de 64 procesadores: más allá no se puede elegir desde un Job.
const MAX_AFINIDAD: u64 = 64;

pub fn perfil_vigente(r: &RendimientoSettings, en_bateria: bool) -> PerfilRendimiento {
    if en_bateria && r.bateria_distinta {
        r.bateria
    } else {
        r.enchufada
    }
}

/// Un tope igual o mayor a lo que hay es «sin límite»; los núcleos vuelven siempre como máscara completa, porque al
/// sacar el límite del Job Windows no devuelve sola la afinidad que ya les aplicó a los procesos.
pub fn limites_de(perfil: PerfilRendimiento, ram_total_mb: u64, nucleos_totales: u64) -> Limites {
    let total = nucleos_totales.clamp(1, MAX_AFINIDAD);
    let nucleos = if perfil.nucleos > 0 { perfil.nucleos.min(total) } else { total };
    let ram_mb = if perfil.ram_mb > 0 && perfil.ram_mb < ram_total_mb { perfil.ram_mb } else { 0 };
    let afinidad = ((1u128 << nucleos) - 1).to_string();
    Limites { ram_mb, nucleos, afinidad }
}

pub fn sin_limites(l: &Limites, nucleos_totales: u64) -> bool {
    l.ram_mb == 0 && l.nucleos >= nucleos_totales.min(MAX_AFINIDAD)
}

/// Nombre del Job Object: uno por proceso dueño (el daemon, o Sloth sin daemon).
pub fn nombre_job(dueno_pid: u64) -> String {
    format!("Local\\Sloth-Rendimiento-{dueno_pid}")
}

/// Script de PowerShell 5.1 (viene con Windows) que arma el Job Object de las terminales: recorre el árbol de procesos
/// desde SLOTH_JOB_RAIZ, les pone el tope de memoria y la afinidad, y le deja un handle del Job al proceso dueño para que
/// el nombre siga vivo y los límites se puedan cambiar o sacar después. Los datos llegan por variables de entorno
/// (`entorno_job`), nunca dentro del código. Es el mismo texto que el de Node (lo revisa un test).
pub const SCRIPT_JOB: &str = r#"$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class SlothJob {
  [StructLayout(LayoutKind.Sequential)] struct BASIC { public long a; public long b; public uint LimitFlags; public UIntPtr MinWS; public UIntPtr MaxWS; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass; }
  [StructLayout(LayoutKind.Sequential)] struct IO { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)] struct EXT { public BASIC Basic; public IO Io; public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit; public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr attrs, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int cls, IntPtr info, uint len);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DuplicateHandle(IntPtr srcProc, IntPtr src, IntPtr dstProc, out IntPtr dst, uint access, bool inherit, uint opts);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static int Aplicar(string nombre, long memBytes, ulong afinidad, uint[] pids, uint dueno) {
    IntPtr job = CreateJobObjectW(IntPtr.Zero, nombre);
    if (job == IntPtr.Zero) throw new Win32Exception();
    bool nuevo = Marshal.GetLastWin32Error() != 183;
    try {
      EXT info = new EXT();
      if (memBytes > 0) { info.Basic.LimitFlags |= 0x200; info.JobMemoryLimit = (UIntPtr)(ulong)memBytes; }
      if (afinidad != 0) { info.Basic.LimitFlags |= 0x10; info.Basic.Affinity = (UIntPtr)afinidad; }
      int n = Marshal.SizeOf(typeof(EXT));
      IntPtr p = Marshal.AllocHGlobal(n);
      try {
        Marshal.StructureToPtr(info, p, false);
        if (!SetInformationJobObject(job, 9, p, (uint)n)) throw new Win32Exception();
      } finally { Marshal.FreeHGlobal(p); }
      int ok = 0;
      foreach (uint pid in pids) {
        IntPtr h = OpenProcess(0x0101, false, pid);
        if (h == IntPtr.Zero) continue;
        if (AssignProcessToJobObject(job, h)) ok++;
        CloseHandle(h);
      }
      if (nuevo && dueno != 0) {
        IntPtr hp = OpenProcess(0x0040, false, dueno);
        if (hp == IntPtr.Zero) throw new Win32Exception();
        IntPtr dup;
        bool dupOk = DuplicateHandle(GetCurrentProcess(), job, hp, out dup, 0, false, 2);
        CloseHandle(hp);
        if (!dupOk) throw new Win32Exception();
      }
      return ok;
    } finally { CloseHandle(job); }
  }
}
'@
$raiz = [uint32]$env:SLOTH_JOB_RAIZ
$excluir = $env:SLOTH_JOB_EXCLUIR
$hijos = @{}
foreach ($p in Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, ExecutablePath) {
  if ($excluir -and $p.ExecutablePath -eq $excluir) { continue }
  $k = [uint32]$p.ParentProcessId
  if (-not $hijos.ContainsKey($k)) { $hijos[$k] = New-Object System.Collections.Generic.List[uint32] }
  $hijos[$k].Add([uint32]$p.ProcessId)
}
$pids = New-Object System.Collections.Generic.List[uint32]
$visto = New-Object System.Collections.Generic.HashSet[uint32]
$cola = New-Object System.Collections.Generic.Queue[uint32]
if ($env:SLOTH_JOB_INCLUIR_RAIZ -eq '1') { $pids.Add($raiz) }
[void]$visto.Add($raiz)
$cola.Enqueue($raiz)
while ($cola.Count -gt 0) {
  $padre = $cola.Dequeue()
  if (-not $hijos.ContainsKey($padre)) { continue }
  foreach ($h in $hijos[$padre]) {
    if ($visto.Add($h)) { $pids.Add($h); $cola.Enqueue($h) }
  }
}
$n = [SlothJob]::Aplicar($env:SLOTH_JOB_NOMBRE, [int64]$env:SLOTH_JOB_RAM_BYTES, [uint64]$env:SLOTH_JOB_AFINIDAD, $pids.ToArray(), [uint32]$env:SLOTH_JOB_DUENO)
Write-Output "{`"procesos`":$n,`"vistos`":$($pids.Count)}"
"#;

/// Para `-EncodedCommand`: UTF-16LE en base64, sin archivos temporales.
pub fn script_codificado() -> String {
    let bytes: Vec<u8> = SCRIPT_JOB.encode_utf16().flat_map(u16::to_le_bytes).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// La PowerShell de Windows, sin depender del PATH.
pub fn ruta_powershell(system_root: Option<&str>) -> String {
    let raiz = system_root.filter(|r| !r.is_empty()).unwrap_or("C:\\Windows");
    format!("{}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", raiz.trim_end_matches('\\'))
}

pub fn argumentos_powershell() -> Vec<String> {
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"].iter().map(|s| s.to_string()).chain([script_codificado()]).collect()
}

/// Como el `execFile` de Node: un código distinto de 0 (o no llegar a correr) es error, con la primera línea de stderr.
pub fn resultado_del_script(s: &Salida) -> Result<SalidaJob, String> {
    if s.code != 0 || s.falta || s.vencio {
        let primera = s.stderr.trim_matches(es_blanco_js).split('\n').next().unwrap_or("").trim_end_matches('\r');
        return Err(if primera.is_empty() { "El script de rendimiento falló.".into() } else { primera.into() });
    }
    leer_salida_job(&s.stdout)
}

/// La línea del log al aplicar un perfil.
pub fn resumen_aplicado(l: &Limites, nucleos_totales: u64, s: &SalidaJob) -> String {
    let ram = if l.ram_mb > 0 { format!("{} MB", l.ram_mb) } else { "RAM sin límite".into() };
    format!("{ram}, {}/{nucleos_totales} núcleos, {}/{} procesos", l.nucleos, s.procesos, s.vistos)
}

#[derive(Debug, Clone)]
pub struct PedidoJob {
    pub nombre: String,
    /// Proceso desde el que se recorre el árbol. `f64` porque llega de un número de JS y se valida acá.
    pub raiz: f64,
    /// El daemon entra al Job con sus terminales; Sloth (sin daemon) no, solo sus terminales.
    pub incluir_raiz: bool,
    /// Ejecutable que nunca entra (Electron, en modo sin daemon). Vacío = ninguno.
    pub excluir: String,
    pub limites: Limites,
    /// Proceso que se queda con un handle del Job: mientras viva, el nombre sigue y los límites se pueden cambiar.
    pub dueno: f64,
}

fn pid_valido(n: f64) -> bool {
    n.fract() == 0.0 && n.is_finite() && n > 0.0
}

/// Variables de entorno para el script: solo números validados y una ruta, nada se interpola en el código.
pub fn entorno_job(p: &PedidoJob) -> Result<BTreeMap<String, String>, String> {
    for n in [p.raiz, p.dueno] {
        if !pid_valido(n) {
            return Err(format!("PID inválido: {n}"));
        }
    }
    let mut e = BTreeMap::new();
    e.insert("SLOTH_JOB_NOMBRE".to_string(), p.nombre.clone());
    e.insert("SLOTH_JOB_RAIZ".to_string(), p.raiz.to_string());
    e.insert("SLOTH_JOB_INCLUIR_RAIZ".to_string(), if p.incluir_raiz { "1" } else { "0" }.to_string());
    e.insert("SLOTH_JOB_EXCLUIR".to_string(), p.excluir.clone());
    e.insert("SLOTH_JOB_RAM_BYTES".to_string(), (p.limites.ram_mb * 1024 * 1024).to_string());
    e.insert("SLOTH_JOB_AFINIDAD".to_string(), p.limites.afinidad.clone());
    e.insert("SLOTH_JOB_DUENO".to_string(), p.dueno.to_string());
    Ok(e)
}

#[derive(Debug, Clone, PartialEq)]
pub struct SalidaJob {
    pub procesos: f64,
    pub vistos: f64,
}

/// Lee la línea JSON que imprime el script (la última, tras recortar).
pub fn leer_salida_job(stdout: &str) -> Result<SalidaJob, String> {
    let inesperada = || "Salida inesperada del script de rendimiento.".to_string();
    let recortado = stdout.trim_matches(es_blanco_js);
    let linea = recortado.rsplit('\n').next().unwrap_or("").trim_end_matches('\r');
    let v: Value = serde_json::from_str(linea).map_err(|e| e.to_string())?;
    let o = v.as_object().ok_or_else(inesperada)?;
    match (o.get("procesos").and_then(Value::as_f64), o.get("vistos").and_then(Value::as_f64)) {
        (Some(procesos), Some(vistos)) => Ok(SalidaJob { procesos, vistos }),
        _ => Err(inesperada()),
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Aplicado {
    #[serde(flatten)]
    pub limites: Limites,
    pub procesos: f64,
    pub en: f64,
}

/// Lo que ve la sección «Rendimiento» de la Configuración.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadoRendimiento {
    /// Solo Windows tiene Job Objects.
    pub soportado: bool,
    pub en_bateria: bool,
    #[serde(rename = "ramTotalMB")]
    pub ram_total_mb: u64,
    pub nucleos_totales: u64,
    /// Lo último que quedó aplicado; None si todavía no se aplicó nada en esta sesión.
    pub aplicado: Option<Aplicado>,
    pub error: Option<String>,
    pub aplicando: bool,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const R: RendimientoSettings = RendimientoSettings {
        enchufada: PerfilRendimiento { ram_mb: 8192, nucleos: 8 },
        bateria: PerfilRendimiento { ram_mb: 4096, nucleos: 4 },
        bateria_distinta: true,
    };

    fn perfil(ram_mb: u64, nucleos: u64) -> PerfilRendimiento {
        PerfilRendimiento { ram_mb, nucleos }
    }

    #[test]
    fn perfil_vigente_usa_el_de_bateria_solo_si_esta_a_bateria_y_el_ajuste_esta_prendido() {
        assert_eq!(perfil_vigente(&R, true), R.bateria);
        assert_eq!(perfil_vigente(&R, false), R.enchufada);
        assert_eq!(perfil_vigente(&RendimientoSettings { bateria_distinta: false, ..R }, true), R.enchufada);
    }

    #[test]
    fn limites_de_arma_la_mascara_con_los_primeros_nucleos() {
        assert_eq!(limites_de(perfil(4096, 4), 32_000, 14), Limites { ram_mb: 4096, nucleos: 4, afinidad: "15".into() });
        assert_eq!(limites_de(perfil(0, 1), 32_000, 14).afinidad, "1");
    }

    #[test]
    fn limites_de_cero_o_mas_de_lo_que_hay_es_sin_limite_y_los_nucleos_vuelven_como_mascara_completa() {
        let l = limites_de(perfil(0, 0), 32_000, 14);
        assert_eq!(l, Limites { ram_mb: 0, nucleos: 14, afinidad: "16383".into() });
        assert!(sin_limites(&l, 14));
        assert_eq!(limites_de(perfil(64_000, 99), 32_000, 14).ram_mb, 0);
        assert_eq!(limites_de(perfil(64_000, 99), 32_000, 14).nucleos, 14);
        assert!(!sin_limites(&limites_de(perfil(4096, 0), 32_000, 14), 14));
    }

    #[test]
    fn limites_de_con_64_nucleos_o_mas_no_se_pasa_de_un_grupo_de_afinidad() {
        let l = limites_de(perfil(0, 0), 32_000, 128);
        assert_eq!(l.nucleos, 64);
        assert_eq!(l.afinidad, u64::MAX.to_string());
        assert!(sin_limites(&l, 128));
    }

    #[test]
    fn limites_de_sin_nucleos_detectados_deja_al_menos_uno() {
        assert_eq!(limites_de(perfil(0, 0), 32_000, 0).nucleos, 1);
    }

    fn pedido(raiz: f64, dueno: f64, limites: Limites) -> PedidoJob {
        PedidoJob { nombre: "x".into(), raiz, incluir_raiz: false, excluir: String::new(), limites, dueno }
    }

    #[test]
    fn entorno_job_pasa_todo_como_texto_y_rechaza_pids_invalidos() {
        let limites = limites_de(perfil(2048, 2), 32_000, 14);
        let p = PedidoJob { nombre: nombre_job(42), raiz: 42.0, incluir_raiz: true, excluir: String::new(), limites: limites.clone(), dueno: 42.0 };
        let e = entorno_job(&p).unwrap();
        let esperado: BTreeMap<String, String> = [
            ("SLOTH_JOB_NOMBRE", "Local\\Sloth-Rendimiento-42".to_string()),
            ("SLOTH_JOB_RAIZ", "42".to_string()),
            ("SLOTH_JOB_INCLUIR_RAIZ", "1".to_string()),
            ("SLOTH_JOB_EXCLUIR", String::new()),
            ("SLOTH_JOB_RAM_BYTES", (2048u64 * 1024 * 1024).to_string()),
            ("SLOTH_JOB_AFINIDAD", "3".to_string()),
            ("SLOTH_JOB_DUENO", "42".to_string()),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect();
        assert_eq!(e, esperado);
        for raiz in [0.0, -1.0, 1.5, f64::NAN, f64::INFINITY] {
            assert!(entorno_job(&pedido(raiz, 1.0, limites.clone())).is_err(), "{raiz}");
        }
        assert!(entorno_job(&pedido(1.0, 0.0, limites)).is_err());
    }

    #[test]
    fn leer_salida_job_lee_la_ultima_linea_y_rechaza_lo_que_no_esperaba() {
        assert_eq!(leer_salida_job("aviso\r\n{\"procesos\":3,\"vistos\":4}\r\n").unwrap(), SalidaJob { procesos: 3.0, vistos: 4.0 });
        assert!(leer_salida_job("").is_err());
        assert!(leer_salida_job("{\"procesos\":\"3\"}").is_err());
        assert!(leer_salida_job("[1]").is_err());
        assert!(leer_salida_job("null").is_err());
    }

    #[test]
    fn desde_json_lee_los_perfiles_y_lo_que_falta_es_sin_limite() {
        let r = RendimientoSettings::desde_json(&json!({ "enchufada": { "ramMB": 8192, "nucleos": 8 }, "bateria": { "ramMB": 4096, "nucleos": 4 }, "bateriaDistinta": true }));
        assert_eq!(r, R);
        assert_eq!(RendimientoSettings::desde_json(&json!({ "enchufada": { "ramMB": 2048.0, "nucleos": -1 } })).enchufada, perfil(2048, 0));
        let vacio = RendimientoSettings::desde_json(&Value::Null);
        assert_eq!(vacio, RendimientoSettings { enchufada: perfil(0, 0), bateria: perfil(0, 0), bateria_distinta: false });
    }

    /// El texto del script de Node (src/main/rendimiento-script.ts) tal como lo evalúa el template de JS.
    fn script_de_node() -> String {
        let ruta = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/main/rendimiento-script.ts");
        let ts = std::fs::read_to_string(&ruta).unwrap().replace("\r\n", "\n");
        let inicio = "export const SCRIPT_JOB = `";
        let desde = ts.find(inicio).unwrap() + inicio.len();
        let hasta = desde + ts[desde..].find("\n`\n").unwrap() + 1;
        ts[desde..hasta].replace("\\`", "`")
    }

    #[test]
    fn el_script_es_el_de_node_y_lee_del_entorno_cada_variable_de_entorno_job() {
        assert_eq!(SCRIPT_JOB, script_de_node());
        let p = PedidoJob { nombre: "x".into(), raiz: 1.0, incluir_raiz: true, excluir: String::new(), limites: limites_de(perfil(0, 0), 1000, 4), dueno: 1.0 };
        for v in entorno_job(&p).unwrap().keys() {
            assert!(SCRIPT_JOB.contains(&format!("$env:{v}")), "{v}");
        }
    }

    #[test]
    fn el_script_va_codificado_en_utf16le_como_en_node() {
        let bytes = base64::engine::general_purpose::STANDARD.decode(script_codificado()).unwrap();
        let unidades: Vec<u16> = bytes.chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        assert_eq!(String::from_utf16(&unidades).unwrap(), SCRIPT_JOB);
        let a = argumentos_powershell();
        assert_eq!(a[..5], ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"]);
        assert_eq!(a[5], script_codificado());
        assert_eq!(ruta_powershell(Some("D:\\WIN\\")), "D:\\WIN\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
        assert_eq!(ruta_powershell(None), "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    }

    #[test]
    fn resultado_del_script_toma_la_primera_linea_de_stderr_o_el_texto_de_siempre() {
        let ok = Salida::ok("{\"procesos\":2,\"vistos\":3}\r\n");
        assert_eq!(resultado_del_script(&ok).unwrap(), SalidaJob { procesos: 2.0, vistos: 3.0 });
        assert_eq!(resultado_del_script(&Salida::error(1, "\r\nAcceso denegado.\r\nEn línea 3\r\n")).unwrap_err(), "Acceso denegado.");
        assert_eq!(resultado_del_script(&Salida::error(1, "  ")).unwrap_err(), "El script de rendimiento falló.");
        assert_eq!(resultado_del_script(&Salida { vencio: true, ..ok.clone() }).unwrap_err(), "El script de rendimiento falló.");
        assert_eq!(resultado_del_script(&Salida { falta: true, code: -1, ..Salida::default() }).unwrap_err(), "El script de rendimiento falló.");
        assert!(!resultado_del_script(&Salida::ok("nada")).unwrap_err().is_empty());
    }

    #[test]
    fn resumen_aplicado_es_la_linea_del_log_de_node() {
        let s = SalidaJob { procesos: 3.0, vistos: 4.0 };
        assert_eq!(resumen_aplicado(&limites_de(perfil(2048, 2), 32_000, 14), 14, &s), "2048 MB, 2/14 núcleos, 3/4 procesos");
        assert_eq!(resumen_aplicado(&limites_de(perfil(0, 0), 32_000, 14), 14, &s), "RAM sin límite, 14/14 núcleos, 3/4 procesos");
    }

    #[test]
    fn el_estado_sale_en_camel_case_con_los_limites_aplanados() {
        let limites = limites_de(perfil(2048, 2), 32_000, 14);
        let e = EstadoRendimiento {
            soportado: true,
            en_bateria: false,
            ram_total_mb: 32_000,
            nucleos_totales: 14,
            aplicado: Some(Aplicado { limites, procesos: 3.0, en: 10.0 }),
            error: None,
            aplicando: false,
        };
        assert_eq!(
            serde_json::to_value(&e).unwrap(),
            json!({
                "soportado": true, "enBateria": false, "ramTotalMB": 32000, "nucleosTotales": 14,
                "aplicado": { "ramMB": 2048, "nucleos": 2, "afinidad": "3", "procesos": 3.0, "en": 10.0 },
                "error": null, "aplicando": false
            })
        );
    }
}
