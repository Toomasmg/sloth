//! El ancho que un celu le pide prestado a una terminal para leerla sin deslizar. Solo cambian las columnas (nunca más
//! que las de la PC), siempre se devuelve, y si la PC redimensiona en el medio manda la PC.
//! Los métodos que devuelven un tamaño dicen a cuál hay que llevar la PTY (`None`: no se toca).
use super::terminal_core::tamano_actual;
use std::collections::HashMap;

/// Quién pidió el ancho: solo los pedidos de esa página lo mantienen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Dueno {
    pub sesion: Option<String>,
    pub celu: Option<String>,
}

/// El tamaño que ve una página.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tamano {
    pub cols: u32,
    pub rows: u32,
    pub ajustado: bool,
    /// La PC redimensionó mientras esta página tenía el ancho prestado.
    pub pc_mando: bool,
}

struct Ajuste {
    dueno: Dueno,
    /// El tamaño de la PC cuando se pidió: si cambia, la PC tomó el control.
    pc: (u32, u32),
    /// `None`: la PC tomó el control. Queda anotado hasta que la página lo suelte, para avisarle y no pelearle.
    cols: Option<u32>,
    usado_en: i64,
}

#[derive(Default)]
pub struct Ajustes(HashMap<String, Ajuste>);

impl Ajustes {
    pub fn vacio(&self) -> bool {
        self.0.is_empty()
    }

    pub fn ids(&self) -> Vec<String> {
        self.0.keys().cloned().collect()
    }

    pub fn de_celu(&self, celu: &str) -> Vec<String> {
        self.0.iter().filter(|(_, a)| a.dueno.celu.as_deref() == Some(celu)).map(|(id, _)| id.clone()).collect()
    }

    pub fn vencidos(&self, ahora: i64, vence_ms: i64) -> Vec<String> {
        self.0.iter().filter(|(_, a)| ahora - a.usado_en > vence_ms).map(|(id, _)| id.clone()).collect()
    }

    pub fn pedir(&mut self, id: &str, dueno: Dueno, cols: u32, pc: (u32, u32), ahora: i64) -> Option<(u32, u32)> {
        self.revisar(id, pc);
        let actual = match self.0.get(id) {
            Some(a) if a.cols.is_none() && a.dueno.sesion == dueno.sesion => return None,
            a => a.and_then(|a| a.cols).unwrap_or(pc.0),
        };
        let cols = cols.min(pc.0);
        self.0.insert(id.into(), Ajuste { dueno, pc, cols: Some(cols), usado_en: ahora });
        (cols != actual).then_some((cols, pc.1))
    }

    pub fn soltar(&mut self, id: &str, pc: Option<(u32, u32)>) -> Option<(u32, u32)> {
        let a = self.0.remove(id)?;
        (pc == Some(a.pc) && a.cols? != a.pc.0).then_some(a.pc)
    }

    /// true si había un ancho prestado.
    pub fn pc_mando(&mut self, id: &str) -> bool {
        self.0.get_mut(id).is_some_and(|a| a.cols.take().is_some())
    }

    pub fn olvidar(&mut self, id: &str) {
        self.0.remove(id);
    }

    pub fn usar(&mut self, id: &str, sesion: Option<&str>, ahora: i64) {
        if let Some(a) = self.0.get_mut(id).filter(|a| a.dueno.sesion.as_deref() == sesion) {
            a.usado_en = ahora;
        }
    }

    pub fn tamano(&mut self, id: &str, sesion: Option<&str>, pc: Option<(u32, u32)>) -> Tamano {
        if let Some(pc) = pc {
            self.revisar(id, pc);
        }
        let (cols, rows) = tamano_actual(pc);
        let a = self.0.get(id);
        let prestado = a.and_then(|a| a.cols);
        let pc_mando = a.is_some_and(|a| a.cols.is_none() && a.dueno.sesion.as_deref() == sesion);
        Tamano { cols: prestado.unwrap_or(cols), rows, ajustado: prestado.is_some(), pc_mando }
    }

    fn revisar(&mut self, id: &str, pc: (u32, u32)) {
        if self.0.get(id).is_some_and(|a| a.pc != pc) {
            self.pc_mando(id);
        }
    }
}
