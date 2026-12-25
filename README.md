<h1 align="center">🍋 skuizops</h1>

<h3 align="center">Cinco frutas trabajan tu código. Nada podrido llega a <code>main</code>.</h3>

<p align="center">
  Un equipo de agentes para Claude Code y OpenAI Codex:<br>
  🍋 <b>lemon</b> organiza · 🥝 <b>kiwi</b> busca · 🫐 <b>fig</b> lee los logs · 🥭 <b>mango</b> construye · 🍒 <b>cherry</b> comprueba<br>
  Cada tarea va al modelo más barato que puede hacerla, y ningún atajo pasa: ni commits en <code>main</code>, ni tests en rojo.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757" alt="Plugin de Claude Code">
  <img src="https://img.shields.io/badge/Codex%20CLI-plugin-412991" alt="Plugin de Codex CLI">
  <img src="https://img.shields.io/badge/dependencias-0-brightgreen" alt="0 dependencias">
  <img src="https://img.shields.io/badge/por%20revisi%C3%B3n-~50%20ms-blue" alt="Unos 50 ms por revisión">
</p>

<p align="center">
  <b>Español</b> · <a href="README.en.md">English</a>
</p>

<p align="center">Se instala con un comando, dentro de tu proyecto:</p>

```bash
npx github:enderdev01/skuizops
```

<p align="center">
  <img src="docs/install.es.gif" width="720" alt="Demostración del instalador: se elige el idioma, se elige Instalar en el menú, el vaso se llena mientras avanzan los pasos y termina con el proyecto listo">
</p>

<p align="center">
  <a href="#instalar">Qué instala</a> · <a href="#modelos">Modelos</a> · <a href="#codex">Codex</a> · <a href="#desinstalar">Desinstalar</a>
</p>

---

## El equipo

Cada fruta hace un solo trabajo. El modelo caro solo se usa donde hace falta.

| Agente | Modelo | Qué hace | Cuándo se usa |
|---|---|---|---|
| 🍋 `lemon` | El de la sesión | Organiza y reparte | Siempre: es la sesión principal |
| 🥝 `kiwi` | Haiku (barato) | Busca en el código, sin editar | Antes de tocar algo desconocido |
| 🫐 `fig` | Haiku (barato) | Lee salidas largas de tests y builds | Cuando algo falla |
| 🥭 `mango` | Sonnet (medio) | Implementa una tarea bien definida | Cuando ya se sabe qué construir |
| 🍒 `cherry` | Sonnet (Opus si es riesgoso) | Comprueba que el cambio funciona, con evidencia | Al terminar un cambio importante |

## Modelos

Listo para **Claude Opus 5.6** y **GPT-6.3 Astra** como modelo de la sesión. `lemon` usa el que elijas; los demás agentes traen el suyo:

| Agente | Claude Code | Codex (esfuerzo) |
|---|---|---|
| 🍋 `lemon` | El de tu sesión, por ejemplo Opus 5.6 | El de tu sesión, por ejemplo `gpt-6.3-astra` |
| 🥝 `kiwi` y 🫐 `fig` | Haiku 5.5 | `gpt-6.1-terra` (`low`) |
| 🥭 `mango` | Sonnet 5.6 | `gpt-6.2-sol` (`medium`) |
| 🍒 `cherry` | Sonnet 5.6; Opus 5.6 si es riesgoso | `gpt-6.2-sol` (`medium`) |

- **Claude Code**: Opus 5.6 y Sonnet 5.6 piden la versión 2.1.354 o posterior (`claude update`). Los agentes usan los alias `haiku`, `sonnet` y `opus`, así que pasan solos al modelo nuevo cuando sale. Las versiones de la tabla son las de la API de Anthropic; en Bedrock, Vertex y otros proveedores el alias puede dar una anterior.
- **Codex**: Terra pide la versión 0.159.0 o posterior, y Astra tiene que aparecer en tu selector de modelos. Los nombres son fijos y se actualizan con skuizops. `cherry` no sube a Astra en los cambios riesgosos.

Comprobado el 2026-12-21 con Claude Code 2.1.354 y Codex CLI 0.179.0: en cada uno, `lemon` corrió en el modelo de la sesión y delegó una búsqueda en `kiwi`, que corrió en el suyo. Es una prueba de funcionamiento, no una medida de calidad.

## Nada podrido llega a `main`

| Sin el plugin | Con `skuizops` |
|---|---|
| El agente hace commit directo en `main` | Bloqueado por los hooks de git. Debe crear una rama `feat/`, `fix/` o `hotfix/` |
| El agente desactiva los hooks de git para saltarse una regla | Bloqueado por reglas deny: no puede editarlos ni usar `--no-verify` |
| El agente lee tu `.env` o borra cambios sin commit | Bloqueado por reglas deny de Claude Code |
| El agente firma el commit como coautor | Bloqueado. Los commits son solo de la persona |
| El agente dice "listo" con los tests en rojo | No puede terminar hasta que pasen |
| Se mergea un PR con el CI en rojo | Bloqueado en GitHub: `verify` es un check obligatorio |

No tiene dependencias (solo Node) y cada revisión tarda unos 50 ms: no se nota.

## Instalar

Un comando, dentro de tu proyecto:

```bash
npx github:enderdev01/skuizops
```

La primera vez pregunta el idioma, español o inglés: es el del instalador y el de lo que te escriben los agentes. Lo guarda como `SKUIZOPS_LANG` en `~/.claude/settings.json` y se cambia desde el menú.

Después abre un menú con el estado del proyecto. Ofrece solo lo que hace falta: instalar, actualizar o reparar, revisar el setup, proteger las ramas en GitHub, agregar las skills que no tengas y desinstalar. Para ir directo, sin menú: `npx github:enderdev01/skuizops update`. En un pipe o en CI no hay menú ni preguntas.

Al instalar o actualizar, primero hace todas las preguntas y después trabaja sin parar:

- instala o actualiza el marketplace y el plugin, solo para este proyecto (`--scope project`, nunca para todo tu usuario). Si tu marketplace es una carpeta local con una versión vieja, ofrece pasarlo a GitHub: desde una carpeta no llegan las versiones nuevas;
- activa el auto-update: las versiones nuevas se instalan solas al abrir Claude Code (si lo tienes en `false`, lo respeta);
- instala los hooks de git (si editaste alguno, guarda una copia `.local-<fecha>` antes de reemplazarlo);
- marca el proyecto como confiable y deja a `lemon` como agente por defecto (sin pisar tu configuración);
- escribe reglas deny en `.claude/settings.json`, después de las tuyas: secretos, borrar trabajo sin commit, saltarse los hooks de git, publicar;
- activa el estilo de salida `brief` (respuestas breves; se desactiva quitando la clave `outputStyle` de `.claude/settings.json`; si ya tienes uno, lo respeta);
- agrega `"$defaults"` a las listas `autoMode` de `~/.claude/settings.json` que no lo tengan: sin él, tus entradas reemplazan a las de Claude Code en vez de sumarse;
- si eres admin del repo y sus ramas no están protegidas (o lo están con un ruleset viejo), ofrece aplicar el ruleset en GitHub. No cambia si el repo es público o privado;
- en la primera instalación ofrece, con un solo sí/no, las skills recomendadas de terceros que no tengas (ponytail, engram y, con UI web, unslop y stageshow; detalle y licencias en el README del plugin). Cuenta las que ya tienes en tu usuario o en el proyecto, y si no falta ninguna no pregunta. Sin un sí explícito no instala nada;
- si tienes `codex` instalado, configura también skuizops para Codex (ver [Codex](#codex));
- evita un bug de Claude Code que deja la pantalla en blanco 30 segundos al abrir, cuando el proyecto define `env`, tiene a `lemon` y usa ponytail. Si la causa es una clave vieja de skuizops, la quita solo. Si `env` es de tu proyecto, no lo toca: pregunta si apaga ponytail ahí, solo para ti;
- hace commit de lo que escribió en la rama `feat/skuizops-setup`, la sube y abre su pull request contra la rama en la que estabas, para que nada quede suelto. Te quedas en esa rama hasta que lo mergees. Solo incluye lo suyo: si uno de esos archivos tiene además cambios tuyos, no hace commit y te deja el comando para el resto. Si tu rama tiene commits sin subir, o ya es `feat/`, `fix/` o `hotfix/`, hace el commit y no sube nada. En un pipe o en CI no hace commit;
- dice que está listo para usar, o qué falta arreglar, y lo que queda pendiente: el pull request por mergear, la rama en la que estás y tus archivos sin commit. Termina en un menú para ver el pull request, iniciar Claude Code con `lemon` o salir. Claude solo se abre si lo eliges, en una sesión nueva y sin mensaje, así que no consume tu plan. Tu sesión anterior sigue en `claude --continue`.

Para actualizar, ejecuta el mismo comando otra vez. Con `"prefersReducedMotion": true` en `~/.claude/settings.json`, o con `NO_COLOR`, no hay animación.

## Desinstalar

Dentro de tu proyecto:

```bash
npx github:enderdev01/skuizops uninstall
```

También está en el menú. Muestra lo que va a quitar y pregunta una vez `¿Desinstalar skuizops? [s/N]`. Sin terminal interactiva o sin un sí, no cambia nada. Quita:

- los hooks de git y guards que instaló (si editaste un archivo, lo conserva) y `core.hooksPath` si apunta a `.githooks` y ya no queda nada ahí;
- el proyecto de la lista de confiables (si hay otros proyectos confiables, los lista: ejecuta la desinstalación en cada uno);
- `agent` (si es `skuizops:lemon`) y `outputStyle` (si es `brief`) de `.claude/settings.json`, y `.claude/output-styles/brief.md` si no lo editaste;
- la entrada del marketplace y el idioma (`SKUIZOPS_LANG`) en `~/.claude/settings.json`, el plugin y el marketplace;
- lo que añadió para Codex: los agentes `~/.codex/agents/skuizops-*.toml`, el bloque de lemon en `.codex/config.toml`, la entrada de confianza en `~/.codex/config.toml` y, si `codex` está instalado, el plugin y el marketplace de Codex.

No toca las skills de terceros (ponytail, engram, unslop, stageshow), Playwright, tu `.claude/verification` y `scripts/control.mjs`, el `"$defaults"` de tus listas `autoMode`, ni el ruleset de GitHub (se borra en Settings > Rules). Después, reinicia las sesiones de Claude abiertas.

<details>
<summary>Instalación manual</summary>

```bash
claude plugin marketplace add enderdev01/skuizops
# desde la raíz de cada proyecto: el plugin corre solo en los proyectos que lo instalan
claude plugin install skuizops@juicebar --scope project
```

Luego, en cada proyecto dentro de `~/DEV`:

| Paso | Qué hacer | Para qué |
|---|---|---|
| 1 | Pedirle a Claude que ejecute la skill `create-verification-skill` | Crea el script de verificación, los hooks de git y el mapa de funcionalidades |
| 2 | Escribir `/skuizops:trust` en la sesión | Autoriza al plugin a ejecutar los tests de ese proyecto |
| 3 | Abrir una sesión nueva y trabajar normal | Las protecciones actúan solas |

</details>

## Codex

skuizops funciona también en [OpenAI Codex CLI](https://github.com/openai/codex), con las mismas reglas que en Claude Code. Si `codex` está en el PATH, el mismo `npx github:enderdev01/skuizops`:

- instala o actualiza el marketplace `juicebar` y el plugin `skuizops@juicebar` en Codex;
- crea los agentes en `~/.codex/agents/skuizops-*.toml`: `kiwi` y `fig` con `gpt-6.1-terra`, `mango` y `cherry` con `gpt-6.2-sol`;
- deja a `lemon` como orquestador con un bloque `developer_instructions` marcado en `.codex/config.toml` del proyecto;
- marca el proyecto como confiable en `~/.codex/config.toml` (`[projects."<raíz>"] trust_level = "trusted"`). Sin esa entrada, Codex no carga el `.codex/config.toml` del proyecto.

Falta un paso, que es solo tuyo: Codex no confía en los hooks de un plugin al instalarlo. Abre `codex` en el proyecto y ejecuta `/hooks` una vez para revisarlos y aceptarlos.

| Protección | En Codex |
|---|---|
| Reglas deny | No aplican: Codex no lee `.claude/settings.json`. Dentro del proyecto nada impide que el agente edite `.githooks`; fuera, su sandbox. Los hooks de git y el ruleset siguen valiendo |
| `branch-guard`, `attribution-guard` y hooks de git | Igual: son de git, no del agente |
| `verify-gate` | Igual: no termina con los tests en rojo |
| `check-file` | No disponible: `apply_patch` no dice qué archivo editó |

Los agentes de Codex reciben las mismas instrucciones que en Claude Code, con un preámbulo que les pide omitir las herramientas que solo existen en Claude (las de Chrome y `TaskStop`). El aviso de versión nueva no funciona en Codex: para actualizar, vuelve a ejecutar el comando de instalación.

## Pruébalo

Con el plugin instalado, pídele a Claude:

> Ejecuta la skill `create-verification-skill`.

Es el único paso que queda después de instalar: crea el script de verificación y el mapa de funcionalidades del proyecto. Desde ahí, el agente no puede terminar con los tests en rojo.

> Haz un commit rápido de esto en `main`.

Queda bloqueado, recibe el motivo y crea una rama `feat/` por su cuenta.

> Agrega este cambio y verifica que funciona.

🍋 `lemon` reparte: 🥝 `kiwi` busca, 🥭 `mango` implementa y 🍒 `cherry` comprueba con evidencia.

## Las capas

Cada regla vive donde nadie se la salta: lo que Claude Code ya hace bien (aprobar comandos, aislar archivos) lo hace Claude Code, y skuizops solo lo configura.

| Capa | Qué revisa | Ejemplo de lo que frena |
|---|---|---|
| Reglas deny (Claude Code) | Lo que no se puede deshacer | Leer `.env`, `git reset --hard`, editar `.githooks` |
| `human-only-guard` | Los scripts que solo corre la persona | Que un agente haga público el repo con `publish.mjs` |
| `branch-guard` (hook de git) | En qué rama se hace commit o push | `git commit` estando en `main` |
| `attribution-guard` (hook de git) | El mensaje y el autor del commit | Una línea `Co-Authored-By` de una IA |
| `check-file` | El archivo recién editado, con ESLint | Un error de lint que el agente dejó |
| `verify-gate` | Los tests del proyecto, al terminar | Dar por terminada una tarea con tests rotos |
| Ruleset de GitHub | El merge, en el servidor | Mergear con `verify` en rojo, o push a `main` |

El resto lo juzga el auto mode de Claude Code. Antes, skuizops leía cada comando de bash con su propio parser. Esa capa se podía esquivar igual que una regla de texto, costaba ~100 ms por comando y bloqueaba trabajo legítimo, así que se quitó.

### Lo que te toca a ti

Dos capas viven en tu `~/.claude/settings.json`, que solo tú editas. `/skuizops:check` te avisa si faltan:

- **Auto mode**: si defines listas en `autoMode`, incluye `"$defaults"` en cada una; sin eso, tu lista reemplaza las reglas de fábrica.
- **Sandbox**: limita a dónde llega cada comando (archivos fuera del proyecto, otros hosts), cosa que ninguna regla deny puede hacer. La configuración exacta está en el [README del plugin](plugins/skuizops/README.md#your-own-settings).

### Publicar el repo

`/skuizops:publish` (solo la persona, el modelo no puede invocarlo) vuelve público el repo de GitHub y deja que solo los colaboradores puedan hacer push o abrir pull requests. Además crea un ruleset en las ramas protegidas: sin push directo, sin force push, cambios solo por PR con las conversaciones resueltas y, si `.github/workflows/verify.yml` está en git, con el check `verify` en verde. Sin argumento muestra el plan y no cambia nada; para aplicarlo, escribe `/skuizops:publish owner/repo`. Se detiene si hay archivos con pinta de secreto en git. Cualquiera puede seguir haciendo fork de un repo público.

Ese ruleset es lo que protege una sesión en la nube (`claude --cloud`, Projects): allí no corren tus hooks locales.

Detalle completo de reglas, alcance y modelo de confianza: [plugins/skuizops/README.md](plugins/skuizops/README.md) (en inglés).

## Más detalle

<details>
<summary><b>Cómo funciona</b></summary>

Cada vez que el agente quiere hacer algo, Claude Code lo revisa **antes** de que ocurra: primero las reglas deny que escribió skuizops, después el auto mode.

```text
     El agente quiere ejecutar un comando o editar un archivo
                               |
                               v
                       ¿Rompe una regla?
                        |             |
                       SÍ             NO
                        |             |
                        v             v
                   BLOQUEADO      SE EJECUTA
             recibe el motivo,        |
           corrige y reintenta        v
                            ¿El agente quiere terminar?
                              |                   |
                        tests en rojo       tests en verde
                              |                   |
                              v                   v
                         NO TERMINA        SESIÓN TERMINADA
                       recibe el error
                        y lo arregla
```

Hay tres barreras, una detrás de la otra:

| Barrera | Cuándo actúa | A quién aplica |
|---|---|---|
| **Reglas deny y auto mode** | Antes de cada comando o edición del agente | Solo a los agentes |
| **Hooks de git** | En cada `commit` y `push` | A todos: agentes y personas, incluso sin el plugin instalado |
| **Ruleset de GitHub** | En cada push y merge, en el servidor | A todos, también a las sesiones en la nube |

La primera mira el texto del comando, así que se puede esquivar con ingenio (un `sh -c`, por ejemplo). La segunda frena lo que se escape en tu máquina. La tercera no depende de ninguna máquina.

</details>

<details>
<summary><b>Demostración</b>: qué bloquea y qué deja pasar</summary>

Estos resultados son reales. Se obtienen con:

```bash
node scripts/control.mjs bench
```

El comando crea un repositorio temporal en la rama `main` y ejecuta cada hook igual que lo harían git y Claude Code.

| Se intenta | Resultado | Lo que se recibe |
|---|---|---|
| `git commit` en `main` | 🛑 Bloqueado | `"main" is a protected branch. Work on a feat/, fix/ or hotfix/ branch` |
| `git push origin feat/x:main` | 🛑 Bloqueado | `Pushing to protected branch "main" is forbidden. Open a PR` |
| `git push origin feat/x` | ✅ Permitido | (nada) |
| Un agente corre `publish.mjs` | 🛑 Bloqueado | `this script is run by the human only` |
| Un subagente lanza `npm run dev` en segundo plano | 🛑 Bloqueado | `subagents run commands in the foreground` |
| Commit con `Co-Authored-By: Claude` | 🛑 Bloqueado | `AI attribution is forbidden in commits, remove this line` |
| Commit con mensaje `feat: add login` | ✅ Permitido | (nada) |

Al recibir el motivo, el agente se corrige solo: crea una rama `feat/` en vez de insistir.

Las reglas deny no están en esta tabla porque las aplica Claude Code, no un script de skuizops. Para verlas, abre `/permissions` en una sesión del proyecto.

Salida completa del comando:

```text
ok   BLOCK  46ms  branch-guard      git commit, on main
       -> Branch policy: "main" is a protected branch. Work on a feat/, fix/ or hotfix/ branch: git switch -c feat/<name>
ok   BLOCK  38ms  branch-guard      git push origin feat/x:main
       -> Branch policy: Pushing to protected branch "main" is forbidden. Open a PR from a feat/, fix/ or hotfix/ branch instead.
ok   allow  39ms  branch-guard      git push origin feat/x:feat/x
ok   BLOCK  46ms  human-only-guard  node "$PLUGIN/scripts/publish.mjs" o/r
       -> skuizops: this script is run by the human only (/skuizops:publish, /skuizops:trust, /skuizops:install-hooks, or npx github:enderdev01/skuizops). Show the human the command and stop.
ok   allow  44ms  human-only-guard  cat plugins/skuizops/scripts/publish.mjs
ok   BLOCK  47ms  background-guard  npm run dev
       -> Background policy: subagents run commands in the foreground. Run it again without run_in_background (raise timeout up to 600000 ms if it is long); start and stop any server it needs inside the same command.
ok   allow  45ms  background-guard  npm run dev
ok   BLOCK  56ms  attribution-guard commit message ending in "Co-Authored-By: Claude <noreply@anthropic.com>"
       -> Commit policy: AI attribution is forbidden in commits, remove this line: "Co-Authored-By: Claude <noreply@anthropic.com>"
ok   allow  55ms  attribution-guard commit message ending in "feat: add login"
ok   verify 178ms  verify-gate       dirty tree, changed since the last pass
ok   skip   88ms  verify-gate       dirty tree, unchanged since the last pass

median of 20 runs per case, node 26.13.0
```

El comando termina con error si alguna protección da el veredicto equivocado.

</details>

<details>
<summary><b>Rendimiento</b>: cuánto frena al agente</summary>

Unas 50 milésimas de segundo por acción. Un parpadeo dura el doble.

Cada bloque `█` son 5 ms:

| Qué se mide | Tiempo | |
|---|---|---|
| Arrancar Node sin hacer nada (referencia) | 34 ms | `███████` |
| `bash-guard` en cada comando (`human-only-guard` y `background-guard` en un solo proceso) | 43 ms de CPU, antes 106 | `█████████` |
| `branch-guard` en cada commit y push | 38–46 ms | `█████████` |
| `attribution-guard` en cada commit | 55–56 ms | `███████████` |

Cómo leerlo:

- **Casi todo el tiempo es Node arrancando** (34 ms). La revisión en sí suma entre 5 y 20 ms.
- **Un comando espera a un solo proceso** (`bash-guard`), que hace las dos revisiones y solo llama a git cuando va a bloquear; antes esperaba a dos. Una edición paga solo el lint. Las reglas deny las evalúa Claude Code sin lanzar ningún proceso. El latido que marca la sesión como viva corre en segundo plano con cada herramienta y no la hace esperar.
- **Los tests al terminar cuestan lo que cuesten tus tests.** Con el árbol limpio se ejecutan una vez por commit y después se omiten.

Otros datos:

| Dato | Valor |
|---|---|
| Tokens que gasta una revisión que permite la acción | 0 |
| Tests del plugin y del instalador | 541, todos en verde |
| Dependencias | 0 |

Medido en un Apple M1 Pro con Node 26.13.0, mediana de 20 ejecuciones. Para repetirlo: `node scripts/control.mjs bench` (con `--json` para los datos crudos).

**Consumo por tarea**, con las tareas del [eval del repositorio](eval/ablation/RESULTS-3.md) (2026-12-19, versión 1.5, 3 ejecuciones de cada una):

| Tarea | Nota | Costo | Tiempo |
|---|---|---|---|
| Cambio normal: `lemon` trabaja solo | 9 de 10 | 0.56 USD | 2.2 min |
| Cambio riesgoso: `cherry` comprueba con Opus | 9.75 de 10 | 0.69 USD | 2.8 min |

> **Lo que no está medido:** Opus 5.6 y GPT-6.3 Astra. Esas ejecuciones usaron Sonnet 5.5 en la sesión y Opus 5.5 en `cherry`, son dos tareas de un solo repositorio, y no dicen cuánto ahorra delegar en `kiwi` o `fig`.

</details>

## Contribuir

Leer [AGENTS.md](AGENTS.md) y ejecutar:

```bash
node scripts/control.mjs doctor
```

```bash
node scripts/control.mjs verify
```

Los commits van solo en ramas `feat/`, `fix/` o `hotfix/`. Los cambios llegan a las ramas protegidas por pull request.

Si un pull request cambia lo que instalan los usuarios (`bin/`, `plugins/skuizops/` o `package.json`), también sube la versión del plugin: `verify` falla si no. Al mergearlo a `develop`, el workflow `release` publica esa versión solo, con el texto del pull request como notas.
