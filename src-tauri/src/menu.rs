//! Menú de la app en macOS, en castellano, con «Edición → Ortografía y gramática».
//!
//! La ortografía la revisa el corrector del sistema, el mismo de Pages o Mail: reconoce el idioma de
//! cada párrafo (español, inglés…) y «Aprender ortografía» guarda la palabra en el diccionario del
//! usuario. Las órdenes del menú se mandan al visor (el primero en la cadena de respuesta), que las
//! atiende y guarda su estado en las preferencias de la app.

use objc2::{runtime::Sel, sel, MainThreadMarker};
use objc2_app_kit::NSApplication;
use objc2_foundation::{NSBundle, NSNotificationCenter, NSString, NSUserDefaults, NSUserDefaultsDidChangeNotification};
use tauri::{
    menu::{CheckMenuItem, CheckMenuItemBuilder, Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    AppHandle, Manager, Runtime, Wry,
};

const CONTINUOUS: &str = "WebContinuousSpellCheckingEnabled";
const GRAMMAR: &str = "WebGrammarCheckingEnabled";
const AUTOCORRECT: &str = "WebAutomaticSpellingCorrectionEnabled";

fn defaults() -> objc2::rc::Retained<NSUserDefaults> {
    NSUserDefaults::standardUserDefaults()
}

fn is_on(key: &str) -> bool {
    defaults().boolForKey(&NSString::from_str(key))
}

/// Si el usuario aún no eligió en Organon, deja el valor de Organon: revisar al escribir, sí; corregir
/// solo, no (en una tesis con latín, la corrección automática cambiaría palabras que están bien). Se
/// mira solo lo guardado para Organon, no lo general del Mac, que puede tener la corrección encendida.
pub fn set_defaults() {
    let d = defaults();
    // Sin paquete (`tauri dev`), las preferencias van a nombre del ejecutable.
    let id = NSBundle::mainBundle().bundleIdentifier().or_else(|| {
        let exe = std::env::current_exe().ok()?;
        Some(NSString::from_str(exe.file_name()?.to_str()?))
    });
    let Some(id) = id else { return };
    let own = d.persistentDomainForName(&id);
    for (key, value) in [(CONTINUOUS, true), (AUTOCORRECT, false)] {
        let k = NSString::from_str(key);
        if own.as_ref().map_or(true, |o| o.objectForKey(&k).is_none()) {
            d.setBool_forKey(value, &k);
        }
    }
}

/// Manda una orden de AppKit a quien tenga el foco (el visor).
fn send(action: Sel) {
    if let Some(mtm) = MainThreadMarker::new() {
        let app = NSApplication::sharedApplication(mtm);
        unsafe { app.sendAction_to_from(action, None, None) };
    }
}

/// Las casillas del menú, para reflejar lo que de verdad quedó tras cada cambio.
pub struct SpellingChecks {
    continuous: CheckMenuItem<Wry>,
    grammar: CheckMenuItem<Wry>,
    autocorrect: CheckMenuItem<Wry>,
}

pub fn build(app: &AppHandle<Wry>) -> tauri::Result<Menu<Wry>> {
    let continuous = CheckMenuItemBuilder::with_id("ortografia-al-escribir", "Revisar ortografía al escribir").checked(is_on(CONTINUOUS)).build(app)?;
    let grammar = CheckMenuItemBuilder::with_id("ortografia-gramatica", "Revisar gramática con la ortografía").checked(is_on(GRAMMAR)).build(app)?;
    let autocorrect = CheckMenuItemBuilder::with_id("ortografia-automatica", "Corregir la ortografía automáticamente").checked(is_on(AUTOCORRECT)).build(app)?;
    let spelling = SubmenuBuilder::new(app, "Ortografía y gramática")
        .item(&MenuItemBuilder::with_id("ortografia-panel", "Mostrar ortografía y gramática").accelerator("Cmd+Shift+;").build(app)?)
        .item(&MenuItemBuilder::with_id("ortografia-ahora", "Revisar el texto ahora").accelerator("Cmd+;").build(app)?)
        .separator()
        .item(&continuous)
        .item(&grammar)
        .item(&autocorrect)
        .build()?;
    app.manage(SpellingChecks { continuous, grammar, autocorrect });
    // Lo que se cambie desde el clic derecho o el panel de ortografía también se refleja en el menú:
    // el visor lo guarda en las preferencias, y cada cambio de preferencias lo avisa.
    let handle = app.clone();
    let block = block2::RcBlock::new(move |_| refresh(&handle));
    let observer = unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(Some(NSUserDefaultsDidChangeNotification), None, None, &block)
    };
    // Mientras viva la app.
    std::mem::forget(observer);

    let name = app.package_info().name.clone();
    let app_menu = SubmenuBuilder::new(app, &name)
        .item(&PredefinedMenuItem::about(app, Some(&format!("Acerca de {name}")), None)?)
        .separator()
        .item(&PredefinedMenuItem::services(app, Some("Servicios"))?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some(&format!("Ocultar {name}")))?)
        .item(&PredefinedMenuItem::hide_others(app, Some("Ocultar otros"))?)
        .item(&PredefinedMenuItem::show_all(app, Some("Mostrar todo"))?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some(&format!("Salir de {name}")))?)
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edición")
        .item(&PredefinedMenuItem::undo(app, Some("Deshacer"))?)
        .item(&PredefinedMenuItem::redo(app, Some("Rehacer"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("Cortar"))?)
        .item(&PredefinedMenuItem::copy(app, Some("Copiar"))?)
        .item(&PredefinedMenuItem::paste(app, Some("Pegar"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("Seleccionar todo"))?)
        .separator()
        .item(&spelling)
        .build()?;
    let view = SubmenuBuilder::new(app, "Visualización")
        .item(&PredefinedMenuItem::fullscreen(app, Some("Pantalla completa"))?)
        .build()?;
    let window = SubmenuBuilder::new(app, "Ventana")
        .item(&PredefinedMenuItem::minimize(app, Some("Minimizar"))?)
        .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some("Cerrar ventana"))?)
        .build()?;
    Menu::with_items(app, &[&app_menu, &edit, &view, &window])
}

pub fn on_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    match id {
        "ortografia-panel" => send(sel!(showGuessPanel:)),
        "ortografia-ahora" => send(sel!(checkSpelling:)),
        "ortografia-al-escribir" => send(sel!(toggleContinuousSpellChecking:)),
        "ortografia-gramatica" => send(sel!(toggleGrammarChecking:)),
        "ortografia-automatica" => send(sel!(toggleAutomaticSpellingCorrection:)),
        _ => return,
    }
    // Una casilla marca lo que el visor dejó guardado, no lo que se pulsó (si el visor no tenía el foco,
    // la orden no llegó y nada cambió).
    refresh(app);
}

/// Pone las casillas como dicen las preferencias.
fn refresh<R: Runtime>(app: &AppHandle<R>) {
    let Some(checks) = app.try_state::<SpellingChecks>() else { return };
    for (item, key) in [(&checks.continuous, CONTINUOUS), (&checks.grammar, GRAMMAR), (&checks.autocorrect, AUTOCORRECT)] {
        let on = is_on(key);
        if item.is_checked().ok() != Some(on) {
            let _ = item.set_checked(on);
        }
    }
}
