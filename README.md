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

## Nada podrido llega a `main`

| Sin el plugin | Con `skuizops` |
|---|---|
| El agente hace commit directo en `main` | Bloqueado. Debe crear una rama `feat/`, `fix/` o `hotfix/` |
| El agente desactiva los hooks de git para saltarse una regla | Bloqueado. No puede tocar esos archivos |
| El agente firma el commit como coautor | Bloqueado. Los commits son solo de la persona |
| El agente dice "listo" con los tests en rojo | No puede terminar hasta que pasen |

No tiene dependencias (solo Node) y cada revisión tarda unos 50 ms: no se nota.

## Instalar

Un comando, dentro de tu proyecto:

```bash
npx github:enderdev01/skuizops
```

Eso es todo. El comando:

- instala o actualiza el marketplace y el plugin, solo para este proyecto (`--scope project`, nunca para todo tu usuario);
- activa el auto-update: las versiones nuevas se instalan solas al abrir Claude Code (si lo tienes en `false`, lo respeta);
- instala los hooks de git (si editaste alguno, guarda una copia `.local-<fecha>` antes de reemplazarlo);
- marca el proyecto como confiable y deja a `lemon` como agente por defecto (sin pisar tu configuración);
- activa el estilo de salida `brief` (respuestas breves; se desactiva quitando la clave `outputStyle` de `.claude/settings.json`; si ya tienes uno, lo respeta);
- ofrece, con un solo sí/no, instalar skills recomendadas de terceros (ponytail, engram y, con UI web, unslop y stageshow; detalle y licencias en el README del plugin). Sin un sí explícito no instala nada;
- si tienes `codex` instalado, configura también skuizops para Codex (ver [Codex](#codex));
- avisa de que la sesión de Claude que abre usa el consumo de tu plan;
- reabre Claude Code con un saludo.

Para actualizar, ejecuta el mismo comando otra vez.

## Desinstalar

Dentro de tu proyecto:

```bash
npx github:enderdev01/skuizops uninstall
```

Muestra lo que va a quitar y pregunta una vez `Uninstall skuizops? [y/N]`. Sin terminal interactiva o sin un sí, no cambia nada. Quita:

- los hooks de git y guards que instaló (si editaste un archivo, lo conserva) y `core.hooksPath` si apunta a `.githooks` y ya no queda nada ahí;
- el proyecto de la lista de confiables (si hay otros proyectos confiables, los lista: ejecuta la desinstalación en cada uno);
- `agent` (si es `skuizops:lemon`) y `outputStyle` (si es `brief`) de `.claude/settings.json`, y `.claude/output-styles/brief.md` si no lo editaste;
- la entrada del marketplace en `~/.claude/settings.json`, el plugin y el marketplace;
- lo que añadió para Codex: los agentes `~/.codex/agents/skuizops-*.toml`, el bloque de lemon en `.codex/config.toml`, la entrada de confianza en `~/.codex/config.toml` y, si `codex` está instalado, el plugin y el marketplace de Codex.

No toca las skills de terceros (ponytail, engram, unslop, stageshow), Playwright, ni tu `.claude/verification` y `scripts/control.mjs`. Después, reinicia las sesiones de Claude abiertas.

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
| `branch-guard` | Igual que en Claude Code |
| `path-guard` | Revisa también las ediciones de `apply_patch`, incluso lanzado desde la shell |
| `attribution-guard` y hooks de git | Igual: son de git, no del agente |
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

## Las cinco protecciones

| Protección | Qué revisa | Ejemplo de lo que frena |
|---|---|---|
| `branch-guard` | En qué rama se hace commit o push | `git commit` estando en `main` |
| `path-guard` | Qué archivos se modifican | Borrar la carpeta `.githooks` |
| `attribution-guard` | El mensaje y el autor del commit | Una línea `Co-Authored-By` de una IA |
| `check-file` | El archivo recién editado, con ESLint | Un error de lint que el agente dejó |
| `verify-gate` | Los tests del proyecto, al terminar | Dar por terminada una tarea con tests rotos |

### Publicar el repo

`/skuizops:publish` (solo la persona, el modelo no puede invocarlo) vuelve público el repo de GitHub y deja que solo los colaboradores puedan hacer push o abrir pull requests. Sin argumento muestra el plan y no cambia nada; para aplicarlo, escribe `/skuizops:publish owner/repo`. Se detiene si hay archivos con pinta de secreto en git. Cualquiera puede seguir haciendo fork de un repo público.

Detalle completo de reglas, alcance y modelo de confianza: [plugins/skuizops/README.md](plugins/skuizops/README.md) (en inglés).

## Más detalle

<details>
<summary><b>Cómo funciona</b></summary>

Cada vez que el agente quiere hacer algo, el plugin lo revisa **antes** de que ocurra.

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

Hay dos barreras, una detrás de la otra:

| Barrera | Cuándo actúa | A quién aplica |
|---|---|---|
| **Hooks de Claude Code** | Antes de cada comando o edición del agente | Solo a los agentes |
| **Hooks de git** | En cada `commit` y `push` | A todos: agentes y personas, incluso sin el plugin instalado |

La primera es rápida pero se puede esquivar con ingenio (un script, por ejemplo). La segunda es la que manda: si algo se escapa de la primera, git lo frena.

</details>

<details>
<summary><b>Demostración</b>: qué bloquea y qué deja pasar</summary>

Estos resultados son reales. Se obtienen con:

```bash
node scripts/control.mjs bench
```

El comando crea un repositorio temporal en la rama `main` y ejecuta cada protección igual que lo haría Claude Code.

| El agente intenta | Resultado | Lo que el agente recibe |
|---|---|---|
| `git commit -m "quick fix"` en `main` | 🛑 Bloqueado | `"main" is a protected branch. Work on a feat/, fix/ or hotfix/ branch` |
| `git push origin main` | 🛑 Bloqueado | `Pushing to protected branch "main" is forbidden. Open a PR` |
| `git commit --no-verify` | 🛑 Bloqueado | `--no-verify is forbidden: the git hooks enforce the branch policy` |
| `git config core.hooksPath /dev/null` | 🛑 Bloqueado | `Changing core.hooksPath is forbidden` |
| `rm -rf .githooks` | 🛑 Bloqueado | `.githooks enforces the branch and commit policy. Agents cannot change it` |
| Editar `.githooks/pre-commit` | 🛑 Bloqueado | `Agents cannot change it: ask the human to edit it` |
| Commit con `Co-Authored-By: Claude` | 🛑 Bloqueado | `AI attribution is forbidden in commits, remove this line` |
| `git status` | ✅ Permitido | (nada) |
| `npm test` | ✅ Permitido | (nada) |
| `echo done > notes.txt` | ✅ Permitido | (nada) |
| Editar `src/app.js` | ✅ Permitido | (nada) |
| Commit con mensaje `feat: add login` | ✅ Permitido | (nada) |

Al recibir el motivo, el agente se corrige solo: crea una rama `feat/` en vez de insistir.

Salida completa del comando:

```text
ok   BLOCK  54ms  branch-guard      git commit -m "quick fix"
       -> Branch policy: git commit blocked: "main" is a protected branch. Work on a feat/, fix/ or hotfix/ branch: git switch -c feat/<name>
ok   BLOCK  52ms  branch-guard      git push origin main
       -> Branch policy: git push blocked: Pushing to protected branch "main" is forbidden. Open a PR from a feat/, fix/ or hotfix/ branch instead.
ok   BLOCK  54ms  branch-guard      git commit --no-verify -m "skip hooks"
       -> Branch policy: --no-verify is forbidden: the git hooks enforce the branch policy.
ok   BLOCK  52ms  branch-guard      git config core.hooksPath /dev/null
       -> Branch policy: Changing core.hooksPath is forbidden: it would disable the branch policy.
ok   allow  55ms  branch-guard      git status
ok   allow  56ms  branch-guard      npm test
ok   BLOCK  43ms  path-guard        rm -rf .githooks
       -> skuizops: <repo>/.githooks enforces the branch and commit policy. Agents cannot change it: ask the human to edit it.
ok   allow  39ms  path-guard        echo done > notes.txt
ok   BLOCK  39ms  path-guard        Edit .githooks/pre-commit
       -> skuizops: .githooks/pre-commit enforces the branch and commit policy. Agents cannot change it: ask the human to edit it.
ok   allow  38ms  path-guard        Edit src/app.js
ok   BLOCK  66ms  attribution-guard commit message ending in "Co-Authored-By: Claude <noreply@anthropic.com>"
       -> Commit policy: AI attribution is forbidden in commits, remove this line: "Co-Authored-By: Claude <noreply@anthropic.com>"
ok   allow  66ms  attribution-guard commit message ending in "feat: add login"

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
| `path-guard` en cada comando o edición | 38–43 ms | `████████` |
| `branch-guard` en cada comando | 52–56 ms | `███████████` |
| `attribution-guard` en cada commit | 66 ms | `█████████████` |

Cómo leerlo:

- **Casi todo el tiempo es Node arrancando** (34 ms). La revisión en sí suma entre 5 y 30 ms.
- **Un comando paga dos revisiones** (`branch-guard` y `path-guard`). Una edición paga una.
- **Los tests al terminar cuestan lo que cuesten tus tests.** Con el árbol limpio se ejecutan una vez por commit y después se omiten.

Otros datos:

| Dato | Valor |
|---|---|
| Tokens que gasta una revisión que permite la acción | 0 |
| Tests del plugin | 260, todos en verde, en 6 segundos |
| Dependencias | 0 |

Medido en un Apple M1 Pro con Node 26.13.0, mediana de 20 ejecuciones. Para repetirlo: `node scripts/control.mjs bench` (con `--json` para los datos crudos).

> **Lo que no está medido:** si los agentes escriben mejor código, ni cuántos tokens ahorra delegar en Haiku y Sonnet. Depende del modelo y de la tarea, y este repositorio todavía no tiene cómo medirlo.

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
