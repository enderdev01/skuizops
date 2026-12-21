// The installer's language. The code writes every text in English; tr() turns it into Spanish where it is shown, so the
// plugin scripts the installer shares with the sessions (check, git hooks, ruleset) stay as they are.
// Keys are the English text with {0}, {1}... for what varies, in order. A text that is not here is shown in English.
export const ES = {
  // ui
  "Five fruits squeeze your code.": "Cinco frutas exprimen tu código.",
  "Number:": "Número:",

  // menu
  "↑ ↓ Enter · q leaves": "↑ ↓ Enter · q sale",
  Project: "Proyecto",
  Setup: "Estado",
  "not installed": "no instalado",
  "v{0}, v{1} is out": "v{0}, ya salió la v{1}",
  "not done yet": "sin hacer",
  "{0} to fix: {1}": "{0} por arreglar: {1}",
  "{0} to fix": "{0} por arreglar",
  complete: "completo",
  "branches protected": "ramas protegidas",
  "branches not protected": "ramas sin proteger",
  "protected with an old ruleset": "protegidas con un ruleset viejo",
  "Install v{0}": "Instalar v{0}",
  "Plugin, git hooks, deny rules and lemon, only for this project": "Plugin, hooks, reglas deny y lemon, solo aquí",
  "Update to v{0}": "Actualizar a v{0}",
  "From v{0}. Also repairs the setup": "Desde v{0}. También repara lo que falte",
  "Repair the setup": "Reparar",
  "Fixes {0}": "Arregla {0}",
  "Run the setup again": "Volver a instalar",
  "Everything is up to date": "Todo está al día",
  "Check the setup": "Revisar",
  "One line per check. Changes nothing": "Una línea por revisión. No cambia nada",
  "Protect the branches on GitHub": "Proteger las ramas en GitHub",
  "Ruleset on {0}. Asks first": "Ruleset en {0}. Pregunta antes",
  "Add skills: {0}": "Agregar skills: {0}",
  "Third party. Only the ones you do not have": "De terceros. Solo las que no tienes",
  Uninstall: "Desinstalar",
  "Shows what it removes and asks first": "Muestra qué quita y pregunta antes",
  Exit: "Salir",
  "Changes nothing": "No cambia nada",
  "Looking at this project": "Mirando este proyecto",
  "Looking again": "Mirando otra vez",
  "Claude Code not found": "No encuentro Claude Code",
  "Install Claude Code first: {0}": "Instala primero Claude Code: {0}",

  // questions
  "skuizops comes from a folder on this machine, {0} ({1}), so v{2} never arrives.": "skuizops viene de una carpeta de esta máquina, {0} ({1}), así que la v{2} nunca llega.",
  "no plugin in it": "sin el plugin dentro",
  "From GitHub, new versions reach every project that uses it. The folder itself is not touched.": "Desde GitHub, las versiones nuevas llegan a todos los proyectos que lo usan. La carpeta no se toca.",
  "Get it from GitHub instead? [Y/n]": "¿Traerlo de GitHub? [S/n]",
  "GitHub ruleset on {0}: no direct push, force push or deletion on the default, main, develop and release branches.": "Ruleset de GitHub en {0}: sin push directo, force push ni borrado en la rama por defecto, main, develop y release.",
  "Changes go through pull requests with their threads resolved, and the verify check must pass.": "Los cambios entran por pull request, con sus conversaciones resueltas y el check verify en verde.",
  "Changes go through pull requests with their threads resolved.": "Los cambios entran por pull request, con sus conversaciones resueltas.",
  "It applies to every collaborator, you included. Whether the repo is public or private does not change.": "Vale para todos los colaboradores, también para ti. No cambia si el repo es público o privado.",
  "Protect them? [y/N]": "¿Protegerlas? [s/N]",
  "Recommended skills you do not have (third party, installed for your user in ~/.claude, latest version of each):": "Skills recomendadas que no tienes (de terceros, se instalan para tu usuario en ~/.claude, última versión de cada una):",
  "Installing or first using these skills can consume your plan usage; how much depends on the project size and your plan.": "Instalar estas skills o usarlas por primera vez puede consumir tu plan; cuánto depende del tamaño del proyecto y de tu plan.",
  "Install {0}? [y/N]": "¿Instalar {0}? [s/N]",

  // steps
  "Updating to v{0}": "Actualizando a v{0}",
  "Setting up": "Configurando",
  "Installing v{0}": "Instalando v{0}",
  "Auto-update": "Actualización automática",
  "Git hooks": "Hooks de git",
  Trust: "Confianza",
  "Lemon orchestrator": "Orquestador lemon",
  "Lemon orchestrator ({0})": "Orquestador lemon ({0})",
  "Output style": "Estilo de salida",
  "Output style ({0})": "Estilo de salida ({0})",
  "Deny rules": "Reglas deny",
  "Deny rules ({0})": "Reglas deny ({0})",
  "GitHub ruleset": "Ruleset de GitHub",
  "Recommended skills": "Skills recomendadas",
  Check: "Revisión",
  "now from GitHub": "ahora desde GitHub",
  added: "agregado",
  updated: "actualizado",
  "v{0}, for this project": "v{0}, para este proyecto",
  "already v{0}": "ya estaba en v{0}",
  "v{0}, it was off and now is on": "v{0}, estaba apagado y ya quedó activo",
  "{0} is not listed for {1} after the install": "{0} no aparece en {1} después de instalarlo",
  "still v{0}, v{1} is out": "sigue en v{0} y ya salió la v{1}",
  "still v{0}, v{1} is out: the marketplace is the folder {2}. Update that folder, or run this in a terminal and accept GitHub": "sigue en v{0} y ya salió la v{1}: el marketplace es la carpeta {2}. Actualiza esa carpeta, o ejecuta esto en una terminal y acepta GitHub",
  "also installed for your user, so it runs in every folder. To keep it to its projects, re-run this setup in each of them, then: {0}": "también está instalado para tu usuario, así que corre en todas las carpetas. Para dejarlo solo en sus proyectos, ejecuta este instalador en cada uno y después: {0}",
  "already set": "ya estaba",
  set: "listo",
  "kept your agent {0}": "se mantiene el tuyo: {0}",
  "migrated from {0}": "migrado desde {0}",
  "removed env.SKUIZOPS_DEFAULT_AGENT, it does nothing with an agent set": "se quitó env.SKUIZOPS_DEFAULT_AGENT, no hace nada con un agente puesto",
  "added {0} rules": "{0} reglas agregadas",
  "fix .claude/settings.json (invalid JSON) and re-run": "arregla .claude/settings.json (JSON inválido) y vuelve a ejecutar",
  "fix ~/.claude/settings.json (invalid JSON) and re-run": "arregla ~/.claude/settings.json (JSON inválido) y vuelve a ejecutar",
  "fix ~/.claude/settings.json (invalid JSON or a broken link) and re-run": "arregla ~/.claude/settings.json (JSON inválido o enlace roto) y vuelve a ejecutar",
  "already on": "ya estaba activa",
  "kept your setting (off)": "se mantiene como la tienes (apagada)",
  "marketplace source unknown, turn it on in /plugin > Marketplaces": "origen del marketplace desconocido, actívala en /plugin > Marketplaces",
  on: "activo",
  "nothing to add": "nada que agregar",
  'added "$defaults" to {0}': 'se agregó "$defaults" a {0}',
  "kept your output style {0}": "se mantiene el tuyo: {0}",
  "not a git repository": "no es un repositorio git",
  "{0} changes": "{0} cambios",
  "up to date": "al día",
  "{0} files up to date": "{0} archivos al día",
  "already trusted": "ya era de confianza",
  "no web UI detected": "no se detectó interfaz web",
  "checking Chromium": "revisando Chromium",
  "already installed": "ya estaba instalado",
  installed: "instalado",
  "{0}, verify must pass": "{0}, con verify en verde",
  "brew not found, not installed. Run: {0} (other methods: {1})": "no encuentro brew, no se instaló. Ejecuta: {0} (otras formas: {1})",
  "unslop: the repo holds a symlink or lacks skills/unslop or LICENSE, nothing was copied": "unslop: el repo contiene un enlace simbólico o le falta skills/unslop o LICENSE, no se copió nada",
  "unslop: {0} already exists as a broken link, remove it and re-run": "unslop: {0} ya existe como enlace roto, bórralo y vuelve a ejecutar",

  // end of the setup
  "Finished with errors": "Terminó con errores",
  "skuizops v{0} is ready to use in this project": "skuizops v{0} está listo para usar en este proyecto",
  "skuizops v{0} is installed. Still to fix: {1}": "skuizops v{0} está instalado. Falta arreglar: {1}",
  "Exit Claude and open it again: new sessions start with lemon.": "Sal de Claude y vuelve a abrirlo: las sesiones nuevas empiezan con lemon.",
  "Files of yours without a commit, left as they were: {0}": "Archivos tuyos sin commit, quedaron como estaban: {0}",
  "What now?": "¿Y ahora?",
  "You can start Claude now, with lemon.": "Ya puedes iniciar Claude, con lemon.",
  "See the pull request": "Ver el pull request",
  "Opens it in the browser and comes back here": "Lo abre en el navegador y vuelve aquí",
  "The browser did not open. The pull request: {0}": "No se abrió el navegador. El pull request: {0}",
  "Start Claude": "Iniciar Claude",
  "A new session. Your last one is still in: claude --continue": "Una sesión nueva. La anterior sigue en: claude --continue",
  "Start it later with: claude": "Inícialo después con: claude",
  "Open it with: claude": "Ábrelo con: claude",
  "Commit the setup on a work branch: {0}": "Haz commit del setup en una rama de trabajo: {0}",

  // the 30 s blank start
  'This project sets "env" in {0}. With lemon and ponytail on, a Claude Code bug then leaves the screen blank for 30 s on every start.': 'Este proyecto define "env" en {0}. Con lemon y ponytail activos, un bug de Claude Code deja la pantalla en blanco 30 s en cada arranque.',
  "Turn ponytail off in this project, only for you? [Y/n]": "¿Apagar ponytail en este proyecto, solo para ti? [S/n]",
  "Start time": "Arranque",
  "ponytail off here, only for you": "ponytail apagado aquí, solo para ti",

  // the setup's pull request
  "Pull request": "Pull request",
  "the repo has no commits yet": "el repo todavía no tiene commits",
  "nothing to commit": "nada por guardar",
  "{0} also has edits of yours, commit it yourself": "{0} también tiene cambios tuyos, haz tú el commit",
  "committed on {0}": "commit hecho en {0}",
  "committed on {0}, but its pull request failed": "commit hecho en {0}, pero falló su pull request",
  opened: "abierto",
  "What the skuizops v{0} setup wrote in this project: git hooks, guards and agent settings.": "Lo que escribió el setup de skuizops v{0} en este proyecto: hooks de git, guards y ajustes de los agentes.",
  "Review and merge the pull request of the setup: {0}": "Revisa y mergea el pull request del setup: {0}",
  "You are now on the branch {0}. After the merge: {1}": "Ahora estás en la rama {0}. Después del merge: {1}",
  "You are on the branch {0}, with the setup committed only on this machine.": "Estás en la rama {0}, con el commit del setup solo en esta máquina.",
  "To push it, with your other commits on that branch: {0}": "Para subirlo, junto con tus otros commits de esa rama: {0}",
  "The pull request of the setup is not open. To open it: {0}": "El pull request del setup no está abierto. Para abrirlo: {0}",

  // git hooks (install-hooks.mjs)
  "Installed {0}": "Instalado {0}",
  "Updated {0}": "Actualizado {0}",
  "Backed up your edits of {0} to {1}": "Tus cambios de {0} quedaron guardados en {1}",
  'Replaced the previous hooks path "{0}"': 'Se reemplazó la ruta de hooks anterior "{0}"',
  "{0} is not inside a git repository.": "{0} no está dentro de un repositorio git.",
  "hooks in {0} were installed by skuizops v{1}, newer than this plugin (v{2}). Update the plugin instead: {3}, then {4}, and restart the session.": "los hooks de {0} los instaló skuizops v{1}, más nuevo que este plugin (v{2}). Actualiza el plugin: {3}, después {4}, y reinicia la sesión.",

  // ruleset (publish.mjs)
  "needs gh, logged in, and a GitHub repo": "necesita gh con sesión y un repo de GitHub",
  "only an admin of {0} can set it": "solo un admin de {0} puede ponerlo",
  "private repo: rulesets need a paid plan": "repo privado: pide un plan de pago",

  // check (check.mjs)
  plugin: "plugin",
  sandbox: "sandbox",
  "default agent": "agente por defecto",
  "deny rules": "reglas deny",
  "auto mode defaults": "valores de auto mode",
  "CI verify": "verify en CI",
  "project root": "raíz del proyecto",
  "git hooks": "hooks de git",
  "project guards": "guards del proyecto",
  "trusted project": "proyecto de confianza",
  "old-name leftovers": "restos del nombre viejo",
  "effective language": "idioma",
  "verification map": "mapa de verificación",
  "not installed. Run the installer: {0}": "no instalado. Ejecuta el instalador: {0}",
  "installed but not enabled. Run the installer: {0}": "instalado pero apagado. Ejecuta el instalador: {0}",
  "v{0} is installed here, v{1} is out. Run the installer: {2}": "aquí está la v{0} y ya salió la v{1}. Ejecuta el instalador: {2}",
  ".claude/settings.json is {0}: fix it, then {1}": ".claude/settings.json es {0}: arréglalo y después {1}",
  "invalid JSON": "JSON inválido",
  'set "agent": "{0}" in {1} (run {2} from {3})': 'pon "agent": "{0}" en {1} (ejecuta {2} desde {3})',
  'set "agent": "{0}" in .claude/settings.json': 'pon "agent": "{0}" en .claude/settings.json',
  "run {0}": "ejecuta {0}",
  "none, by choice (env.SKUIZOPS_DEFAULT_AGENT)": "ninguno, por elección (env.SKUIZOPS_DEFAULT_AGENT)",
  'no agent is set: {0}, or set env.SKUIZOPS_DEFAULT_AGENT to "none" to run without one': 'no hay agente: {0}, o pon env.SKUIZOPS_DEFAULT_AGENT en "none" para trabajar sin uno',
  "agent must be a string: {0}": "agent debe ser un texto: {0}",
  "{0} is the old name: {1}": "{0} es el nombre viejo: {1}",
  "{0} (not a skuizops agent, not checked)": "{0} (no es un agente de skuizops, no se revisa)",
  "{0} does not exist: {1}": "{0} no existe: {1}",
  "{0} rules": "{0} reglas",
  "{0} of {1} missing from {2}: run {3}": "faltan {0} de {1} en {2}: ejecuta {3}",
  "{0} of {1} missing from {2}: run {3} from {4}": "faltan {0} de {1} en {2}: ejecuta {3} desde {4}",
  '{0} in ~/.claude/settings.json has no "$defaults", so it replaces the built-in entries: run {1}, which adds it': '{0} en ~/.claude/settings.json no tiene "$defaults" y reemplaza las entradas propias de Claude Code: ejecuta {1}, que lo agrega',
  "start time": "arranque",
  'blank screen for 30 s on every start, a Claude Code bug with "env" in {0} and ponytail on: run {1}, which fixes it': 'pantalla en blanco 30 s en cada arranque, un bug de Claude Code con "env" en {0} y ponytail activo: ejecuta {1}, que lo arregla',
  "off: turn it on in ~/.claude/settings.json (README, Sandbox)": "apagado: se activa en ~/.claude/settings.json (README, Sandbox)",
  "no workflow runs verify on pull requests: the create-verification-skill skill adds one": "ningún workflow ejecuta verify en los pull requests: la skill create-verification-skill agrega uno",
  "core.hooksPath is not .githooks": "core.hooksPath no es .githooks",
  "no .githooks/.skuizops.json manifest": "falta el manifiesto .githooks/.skuizops.json",
  "no manifest": "falta el manifiesto",
  "{0} is outdated": "{0} es una versión vieja",
  "{0} was edited": "{0} fue editado",
  "{0} is not executable": "{0} no es ejecutable",
  "{0} is missing": "falta {0}",
  "/skuizops:install-hooks ({0})": "/skuizops:install-hooks ({0})",
  "installed by v{0}, identical to v{1}": "instalados por la v{0}, idénticos a la v{1}",
  "installed by v{0}, newer than the plugin v{1}: update the plugin with {2}, then {3}": "instalados por la v{0}, más nuevos que el plugin v{1}: actualiza el plugin con {2}, después {3}",
  "delete {0}": "borra {0}",
  "change {0} to {1} in .claude/settings.json": "cambia {0} por {1} en .claude/settings.json",
  "rename {0} to {1} in .claude/settings.json": "renombra {0} a {1} en .claude/settings.json",
  "move {0} to {1} and delete {2}": "mueve {0} a {1} y borra {2}",
  "uninstall the old plugin {0}": "desinstala el plugin viejo {0}",
  "session in {0}, repo root {1}": "sesión en {0}, raíz del repo {1}",
  "es (default)": "es (por defecto)",
  ".claude/verification exists": ".claude/verification existe",
  "none: run the create-verification-skill skill to map how to verify this project": "no hay: la skill create-verification-skill crea el mapa de cómo verificar este proyecto",

  // codex
  "Codex marketplace": "Marketplace de Codex",
  "Codex plugin": "Plugin de Codex",
  "Codex agents": "Agentes de Codex",
  "Codex lemon orchestrator": "Orquestador lemon de Codex",
  "Codex project trust": "Confianza de Codex",
  "wrote {0} agents": "{0} agentes escritos",
  "already up to date": "ya estaban al día",
  "no agents": "sin agentes",
  "removed {0} agents": "{0} agentes quitados",
  "kept your developer_instructions": "se mantiene tu developer_instructions",
  "no .codex/config.toml": "no hay .codex/config.toml",
  "no lemon block": "sin el bloque de lemon",
  "trusted {0} in ~/.codex/config.toml": "{0} marcado de confianza en ~/.codex/config.toml",
  "no skuizops trust entry": "sin entrada de confianza de skuizops",
  "removed trust of {0}": "{0} ya no es de confianza",
  upgraded: "actualizado",
  "CLI not found, skipped": "no encuentro su CLI, se omite",
  "CLI not found, plugin and marketplace left alone": "no encuentro su CLI, el plugin y el marketplace no se tocan",
  "Codex: open codex in this project and run /hooks to review and trust the skuizops hooks.": "Codex: abre codex en este proyecto y ejecuta /hooks para revisar y aprobar los hooks de skuizops.",

  // uninstall
  "skuizops uninstall": "desinstalar skuizops",
  "Git hooks: delete the unedited hook and guard files listed in {0}/.githooks/.skuizops.json, then the manifest, empty folders and core.hooksPath": "Hooks de git: borra los hooks y guards sin editar que lista {0}/.githooks/.skuizops.json, y después el manifiesto, las carpetas vacías y core.hooksPath",
  "Trust: remove {0} from the trust list": "Confianza: quita {0} de la lista de confianza",
  'Project: remove "agent" (if skuizops:lemon) and "outputStyle" (if brief) from {0}/.claude/settings.json, and the unedited .claude/output-styles/brief.md': 'Proyecto: quita "agent" (si es skuizops:lemon) y "outputStyle" (si es brief) de {0}/.claude/settings.json, y .claude/output-styles/brief.md si no lo editaste',
  'Subfolder: remove "agent" (if skuizops:lemon) and "outputStyle" (if brief) from {0}/.claude/settings.json, and the unedited .claude/output-styles/brief.md': 'Subcarpeta: quita "agent" (si es skuizops:lemon) y "outputStyle" (si es brief) de {0}/.claude/settings.json, y .claude/output-styles/brief.md si no lo editaste',
  "User: remove {0} and env.SKUIZOPS_LANG from ~/.claude/settings.json, unless another project still uses skuizops": "Usuario: quita {0} y env.SKUIZOPS_LANG de ~/.claude/settings.json, salvo que otro proyecto siga usando skuizops",
  "Claude: {0} for this project (and for your user, if installed there), then {1} unless another project still uses it": "Claude: {0} en este proyecto (y en tu usuario, si está ahí), y después {1} salvo que otro proyecto lo siga usando",
  "Codex (only if codex is installed): delete {0}, the skuizops:lemon block in {1}, {2}": "Codex (solo si está instalado): borra {0}, el bloque skuizops:lemon de {1}, {2}",
  'Left alone: ponytail, engram, unslop, stageshow, Playwright, your .claude/verification and scripts/control.mjs, the "$defaults" of your autoMode lists, and the skuizops-protected ruleset on GitHub':
    'No se toca: ponytail, engram, unslop, stageshow, Playwright, tu .claude/verification y scripts/control.mjs, el "$defaults" de tus listas autoMode, ni el ruleset skuizops-protected de GitHub',
  "Uninstall skuizops? [y/N]": "¿Desinstalar skuizops? [s/N]",
  "Nothing was changed.": "No se cambió nada.",
  Uninstalling: "Desinstalando",
  "Marketplace setting": "Entrada del marketplace",
  "kept: another project still uses skuizops": "se mantiene: otro proyecto sigue usando skuizops",
  "no manifest, hooks left alone": "sin manifiesto, los hooks no se tocan",
  "manifest unreadable, hooks left alone": "manifiesto ilegible, los hooks no se tocan",
  "kept {0} (you edited it)": "se mantiene {0} (lo editaste)",
  "unset core.hooksPath": "se quitó core.hooksPath",
  "kept core.hooksPath: .githooks still holds files": "se mantiene core.hooksPath: .githooks todavía tiene archivos",
  "removed {0} files": "{0} archivos quitados",
  "not trusted": "no era de confianza",
  "removed from the trust list": "fuera de la lista de confianza",
  "no .claude/settings.json": "no hay .claude/settings.json",
  "no ~/.claude/settings.json": "no hay ~/.claude/settings.json",
  "no agent set": "sin agente",
  "no rules added by skuizops here": "skuizops no agregó reglas aquí",
  "removed {0} rules": "{0} reglas quitadas",
  "outputStyle removed": "outputStyle quitado",
  "brief.md removed": "brief.md quitado",
  "nothing to remove": "nada que quitar",
  "no marketplace entry": "sin entrada del marketplace",
  "not added": "no estaba agregado",
  removed: "quitado",
  "Other projects are still trusted. Run the uninstall in each to clean their files:": "Otros proyectos siguen siendo de confianza. Desinstala en cada uno para limpiar sus archivos:",
  Done: "Listo",
  "Restart open Claude sessions.": "Reinicia las sesiones de Claude abiertas.",
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The most specific key first: "{0} to fix: {1}" before "{0} to fix".
const PATTERNS = Object.entries(ES)
  .filter(([en]) => /\{\d\}/.test(en))
  .map(([en, es]) => ({ chunks: en.split(/\{\d\}/), es }))
  .sort((a, b) => b.chunks.join("").length - a.chunks.join("").length)
  .map(({ chunks, es }) => ({ re: new RegExp(`^${chunks.map(escape).join("(.+?)")}$`, "s"), es }));

let spanish = false;
// code: a SKUIZOPS_LANG value. Anything but Spanish is shown in English.
export const setLang = (code) => (spanish = /^(es|spa)/i.test(code));

// A list of texts (failed checks, problems of a check), only when every one of them is known.
function translateList(text, comma) {
  const parts = text.split(comma);
  const known = parts.length > 1 ? parts.map(translate) : [null];
  return known.every(Boolean) ? known.join(comma) : null;
}
function translate(text) {
  if (Object.hasOwn(ES, text)) return ES[text];
  // Before the patterns: in "a: plugin, deny rules" the {0} of "{0} rules" would take "a: plugin, deny".
  const list = translateList(text, "; ") ?? translateList(text, ", ");
  if (list) return list;
  for (const { re, es } of PATTERNS) {
    const m = re.exec(text);
    if (m) return es.replace(/\{(\d)\}/g, (_, i) => translate(m[Number(i) + 1]) ?? m[Number(i) + 1]);
  }
  return null;
}

// Keeps the spaces and line breaks around the text.
export function tr(text) {
  // No text of the installer is this long, and translate() calls itself once per piece: this is the output of some tool.
  if (!spanish || !text || text.length > 2000) return text;
  const [, before, body, after] = /^(\s*)(.*?)(\s*)$/s.exec(text);
  return `${before}${translate(body) ?? body}${after}`;
}
