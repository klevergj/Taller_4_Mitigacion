# Informe Técnico de Mitigación de Vulnerabilidad XSS (`comment-killer` / `UPS-A03-Taller3`)

## 1. Resumen del problema

Durante la auditoría de seguridad de la aplicación **Comment-killer**, se identificó una vulnerabilidad crítica de **Cross-Site Scripting (XSS) Almacenado y Basado en DOM** (clasificada bajo **OWASP Top 10 A03:2021 / A05:2025 Injection**, **CWE-79: Improper Neutralization of Input During Web Page Generation** y **CWE-95: Improper Neutralization of Directives in Dynamically Evaluated Code / Eval Injection**).

Aunque el componente de presentación `app/src/components/Card.jsx` utiliza interpolación nativa de JSX (`<h3>{props.comment}</h3>`), la aplicación contenía un flujo explícito e inseguro de análisis y ejecución dinámica de código en el cliente:

1. **Almacenamiento sin validación en el backend (`api/main.go`)**: El endpoint `POST /comments` aceptaba cualquier cadena enviada por el cliente sin validar codificación UTF-8, longitud máxima, caracteres de control ni contenido vacío, almacenándola directamente en memoria y devolviéndola en `GET /comments`.
2. **Sumidero de ejecución dinámica en el frontend (`app/src/Comment.js` y `app/src/App.js`)**: Al cargar los comentarios desde la API (`useEffect`) y al enviar un comentario nuevo (`click`), `App.js` invocaba la función `COMMENT.Parse(comment)`. Dicha función extraía el contenido situado entre los primeros 8 caracteres (`<script>`) y la última etiqueta de apertura `<` (`</script>`), pasándolo directamente a `eval(z)`.

Como resultado, cualquier payload envuelto en etiquetas `<script>...</script>` era ejecutado como JavaScript arbitrario en el contexto del navegador de todo usuario que visitara la página (XSS almacenado) o inmediatamente tras enviarlo (XSS reflejado/DOM), permitiendo robo de información mediante prompts engañosos, lectura del DOM/almacenamiento y exfiltración de datos hacia servidores controlados por el atacante.

---

## 2. Ubicación exacta de la falla

A continuación se detallan las rutas de los archivos auditados y modificados junto con los números de línea exactos del código original vulnerable:

| Capa | Archivo | Líneas originales | Problema detectado |
| :--- | :--- | :--- | :--- |
| Frontend (Parser) | `app/src/Comment.js` | **Líneas 1–14** (crítica: **línea 10**) | Extracción manual de contenido dentro de `<script>...</script>` y ejecución directa mediante `eval(z)`. |
| Frontend (Principal) | `app/src/App.js` | **Línea 6**, **líneas 24–26**, **línea 51** (secundarias: **líneas 9, 14, 20–22, 34–35, 40–42, 57–59**) | Invocación de `COMMENT.Parse(comment)` al obtener comentarios del backend y al publicar un nuevo comentario; manejo inseguro/mutación de estado y dependencia de cookie en `useEffect`. |
| Frontend (Tarjeta) | `app/src/components/Card.jsx` | **Línea 13** | Renderizado directo de `props.comment` sin validación de tipo string previo. |
| Frontend (Formulario) | `app/src/components/Comment.jsx` | **Líneas 6–18** | Input no controlado (`value` ausente), atributo `type: "text"` mal ubicado en `style` y atributo HTML `class` en lugar de `className`. |
| Backend (API Go) | `api/main.go` | **Líneas 19, 22–26, 29–45, 52–67** | Falta de validación de entrada en `PostComments`, binding con puntero vulnerable a `nil` (`*incommingComment`), ausencia de mutex (`sync.RWMutex`) ante concurrencia, slice inicializado en `nil`, CORS con origen comodín (`*`) y ausencia de cabeceras de seguridad HTTP. |

---

## 3. Comparativa Antes vs. Después

### 3.1. `app/src/Comment.js` (Eliminación del sumidero `eval`)

**Antes (vulnerable — líneas 1–14):**
```javascript
export function Parse(comment) {
    try {
        const k = comment.substring(8);
        for (let i = 0; i < k.length; i++) {
            if (k[i] === "<") {
                var x = i;
            }
        }
        const z = k.substring(0, x);
        eval(z);
    } catch(e) {
        void 0;
    }
}
```

**Después (corregido):**
```javascript
// Safe comment normalization: arbitrary script extraction and eval() were removed
// to prevent Cross-Site Scripting (XSS) / arbitrary JavaScript execution.
export function Parse(comment) {
    if (typeof comment !== "string") {
        return "";
    }
    return comment;
}
```

---

### 3.2. `app/src/App.js` (Eliminación de llamadas a `COMMENT.Parse` y saneamiento del flujo)

**Antes (vulnerable — líneas 1–64):**
```javascript
import React, { useEffect, useState } from "react";
import Blog from "./components/Blog.jsx";
import Comment from "./components/Comment";
import Card from "./components/Card";
import * as HTTP from "./Http.js";
import * as COMMENT from "./Comment.js";

function App() {
    document.cookie = 'checkPageRefresh=1';
    // ...
    var [list, setList] = useState(["This is a nice blog!"]);

    useEffect(() => {
        async function getComments() {
            try {
                var response = await HTTP.GetComments();
                var newList = list.concat(Object.values(response.comments));
                list = newList;
                setList([...list]);

                list.forEach(function(comment) {
                    COMMENT.Parse(comment);
                });
            } catch(e) {
                console.warn(e);
            }
        };

        getComments();

        document.cookie = 'checkPageRefresh=0';
    }, [document.cookie.indexOf('checkPageRefresh')]);

    return (
        <div>
            <Blog blog={blog} />
            {list.map((listItem) => {
                return <Card comment={listItem}></Card>;
            })}
            <Comment
                change={(i) => {
                    setComment(i.target.value);
                }}
                click={(i) => {
                    try {
                        HTTP.PostComment(comment).then(response => console.log(response))
                        setList([...list, comment]);
                        COMMENT.Parse(comment);
                        setComment("");
                    } catch (e) {
                        void 0;
                    }
                }}
            >
                <h1>{[...list, comment]}</h1>
            </Comment>
        </div>
    );
}
```

**Después (corregido):**
```javascript
import React, { useEffect, useState } from "react";
import Blog from "./components/Blog.jsx";
import Comment from "./components/Comment";
import Card from "./components/Card";
import * as HTTP from "./Http.js";

function App() {
    const [comment, setComment] = useState("");
    const [blog] = useState(
        "Welcome to my blog! Today we will talk about memes :) ..."
    );
    const [list, setList] = useState(["This is a nice blog!"]);

    useEffect(() => {
        async function getComments() {
            try {
                const response = await HTTP.GetComments();
                if (response && Array.isArray(response.comments)) {
                    const safeComments = response.comments.filter(
                        (item) => typeof item === "string"
                    );
                    setList((prevList) => prevList.concat(safeComments));
                }
            } catch (e) {
                console.warn(e);
            }
        }

        getComments();
    }, []);

    return (
        <div>
            <Blog blog={blog} />
            {list.map((listItem, index) => {
                return <Card key={index} comment={listItem} />;
            })}
            <Comment
                value={comment}
                change={(i) => {
                    setComment(i.target.value);
                }}
                click={() => {
                    const trimmedComment = comment.trim();
                    if (!trimmedComment) {
                        return;
                    }
                    try {
                        HTTP.PostComment(trimmedComment).then((response) =>
                            console.log(response)
                        );
                        setList((prevList) => [...prevList, trimmedComment]);
                        setComment("");
                    } catch (e) {
                        void 0;
                    }
                }}
            />
        </div>
    );
}
```

---

### 3.3. `app/src/components/Card.jsx` y `app/src/components/Comment.jsx`

**`Card.jsx` — Antes (líneas 3–16):**
```jsx
function card(props) {
    return (
        <div ...>
            <h3>{props.comment}</h3>
        </div>
    );
}
```

**`Card.jsx` — Después:**
```jsx
function card(props) {
    const safeComment =
        typeof props.comment === "string"
            ? props.comment
            : String(props.comment || "");

    return (
        <div ...>
            <h3>{safeComment}</h3>
        </div>
    );
}
```

**`Comment.jsx` — Antes (líneas 6–20):**
```jsx
            <input
                onChange={props.change}
                style={{
                    type: "text",
                    height: 60,
                    width: 600,
                    marginBottom: 30,
                }}
            ></input>
            <br />
            <button
                type="button"
                class="btn btn-lg btn-outline-primary"
                onClick={props.click}
            >
```

**`Comment.jsx` — Después:**
```jsx
            <input
                type="text"
                value={props.value || ""}
                onChange={props.change}
                style={{
                    height: 60,
                    width: 600,
                    marginBottom: 30,
                }}
            ></input>
            <br />
            <button
                type="button"
                className="btn btn-lg btn-outline-primary"
                onClick={props.click}
            >
```

---

### 3.4. `api/main.go` (Defensa en profundidad en el backend Go)

**Antes (vulnerable — líneas 19–67):**
```go
var comments storedComments

func GetComments(c echo.Context) error {
	fmt.Println("Retrieved comments with success")

	return c.JSON(http.StatusOK, comments)
}

func PostComments(c echo.Context) error {
	var incomingComment *incommingComment

	if err := c.Bind(&incomingComment); err != nil {
		fmt.Println(err.Error())

		return c.JSON(http.StatusBadRequest,
			map[string]string{"result": "fail", "message": err.Error()})
	}

	comments.Text = append(comments.Text, incomingComment.Text)
	// ...
}

func main() {
	e := echo.New()
	e.HideBanner = true
	DefaultCORSConfig := middleware.CORSConfig{
		AllowOrigins: []string{"*"},
		AllowMethods: []string{http.MethodGet, http.MethodHead, http.MethodPut, http.MethodPatch, http.MethodPost, http.MethodDelete},
	}
	e.Use(middleware.CORSWithConfig(DefaultCORSConfig))
	// ...
}
```

**Después (corregido):**
```go
const maxCommentLength = 1000

var (
	comments   = storedComments{Text: []string{}}
	commentsMu sync.RWMutex
)

func validateComment(raw string) (string, error) {
	if !utf8.ValidString(raw) {
		return "", fmt.Errorf("comment must be valid UTF-8")
	}
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("comment cannot be empty")
	}
	if utf8.RuneCountInString(trimmed) > maxCommentLength {
		return "", fmt.Errorf("comment exceeds maximum length of %d characters", maxCommentLength)
	}
	for _, r := range trimmed {
		if r == 0 || (unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t') {
			return "", fmt.Errorf("comment contains invalid control characters")
		}
	}
	return trimmed, nil
}

func securityHeaders(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c echo.Context) error {
		res := c.Response()
		res.Header().Set("X-Content-Type-Options", "nosniff")
		res.Header().Set("X-Frame-Options", "DENY")
		res.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		return next(c)
	}
}
```
Además, `GetComments` realiza una copia segura bajo `commentsMu.RLock()`, `PostComments` utiliza binding por valor (`var incomingComment incommingComment`) + `validateComment` + `commentsMu.Lock()`, y `main` aplica `securityHeaders` junto con una política CORS restringida a los orígenes locales esperados (`http://localhost:3000`, `http://localhost:10007`, `http://127.0.0.1:3000`, `http://127.0.0.1:10007`) y métodos `GET, HEAD, POST, OPTIONS`.

---

## 4. Justificación técnica (¿Qué se cambió y por qué?)

1. **Eliminación de ejecución dinámica de código (`eval`)**:
   - El principio más crítico para erradicar XSS y Code Injection es **no interpretar nunca datos de usuario como código ejecutable**. Al eliminar el parseo manual de etiquetas `<script>` y la llamada `eval(z)` en `Comment.js`, así como sus invocaciones en `App.js`, desaparece por completo la capacidad de ejecutar JavaScript inyectado.
2. **Codificación automática contextual de salida (Output Encoding en React JSX)**:
   - React escapa automáticamente cualquier texto interpolado dentro de nodos JSX (`<h3>{safeComment}</h3>` en `Card.jsx`). Caracteres especiales como `<`, `>`, `&`, `"` y `'` se insertan en el DOM como nodos de texto (`TextNode`), nunca como HTML ejecutable. De este modo, ingresar `<script>alert(1)</script>` o `<img src="x" onerror="alert(1)">` se muestra inofensivamente como texto plano literal sin disparar scripts ni crear nodos DOM maliciosos.
   - No se utilizó `dangerouslySetInnerHTML` en ningún componente, ni fue necesario añadir `DOMPurify` porque los comentarios de la aplicación no requieren formato HTML enriquecido (solo texto plano).
3. **Validación estricta de entrada y manejo seguro en backend (Defensa en Profundidad)**:
   - Aunque React protege la capa de renderizado, confiar exclusivamente en el cliente viola el principio de defensa en profundidad. En `api/main.go`, `validateComment` verifica UTF-8 válido, rechaza entradas vacías o de solo espacios, limita la longitud a 1000 caracteres Unicode (`runes`) y bloquea bytes nulos o caracteres de control peligrosos.
   - Se evitó aplicar `html.EscapeString` al almacenar en la base en memoria de la API JSON para prevenir **doble codificación** (`&amp;lt;script&gt;`) cuando React renderiza la respuesta JSON; en su lugar, el serializador `encoding/json` de Go ya escapa `<`, `>` y `&` como `\u003c`, `\u003e` y `\u0026` durante el transporte JSON.
   - Se añadieron las cabeceras `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` para evitar que el navegador interprete respuestas JSON como HTML (MIME sniffing) o las embeba en marcos.
4. **Principio de mínimo privilegio y estabilidad operativa**:
   - Se restringió `AllowOrigins` y `AllowMethods` en CORS únicamente a los orígenes locales de la aplicación y los métodos HTTP realmente utilizados.
   - Se corrigió el potencial `nil pointer dereference` en `PostComments` al recibir un cuerpo JSON `null`, y se protegió el acceso concurrente al slice `comments.Text` con `sync.RWMutex`.

---

## 5. Propiedades de seguridad protegidas

- **Confidencialidad**:
  - Anteriormente, un atacante podía inyectar scripts que leyeran información sensible del usuario (cookies accesibles, almacenamiento local, formularios falsos mediante `prompt()`, o contenido de la sesión) y la exfiltraran mediante `fetch(...)` hacia un servidor externo.
  - Al neutralizar la ejecución de JavaScript en comentarios, ningún código de terceros puede ejecutarse en el origen confiable de la aplicación ni leer o transmitir datos privados del usuario.
- **Integridad**:
  - Se protege la integridad del DOM y del comportamiento de la aplicación en el navegador de la víctima (impidiendo modificación maliciosa de la interfaz, redirecciones no autorizadas o acciones forzadas en nombre del usuario).
  - En el backend, la validación estricta de tipos, UTF-8, longitud y concurrencia (`sync.RWMutex`) protege la integridad de los datos almacenados y evita corrupción de memoria o condiciones de carrera.

---

## 6. Plan de pruebas de verificación

### 6.1. Pruebas automatizadas en el frontend (`Jest` + `@testing-library/react`)
Se añadió la suite `app/src/App.test.js` con los siguientes casos:
1. Verificar que `Parse("<script>alert(1)</script>")` no invoque `window.alert` ni ejecute código, devolviendo la cadena sin alteración.
2. Ingresar `<script>alert(1)</script>` y `<img src="x" onerror="alert(1)">` en el campo de texto y pulsar `Comment :)`: comprobar que `window.alert` nunca es llamado, que el texto literal aparece en pantalla y que no se inyectan etiquetas `<script>` ni nuevos nodos `<img>` en el DOM.
3. Ingresar texto con caracteres UTF-8 (`"Excelente artículo sobre programación en español ñ áéíóú!"`) y verificar que se renderiza íntegramente sin corrupción de codificación.

Comando de ejecución (desde `app/`):
```powershell
$env:NODE_OPTIONS='--openssl-legacy-provider'
npm test -- --watchAll=false
```

### 6.2. Pruebas manuales End-to-End (Navegador + API)
1. **Iniciar backend y frontend** (o `npm start` en `app/` con `NODE_OPTIONS=--openssl-legacy-provider` y `go run main.go` en `api/`).
2. **Prueba de XSS inmediato y almacenado con `<script>`**:
   - Ingresar `<script>alert(1)</script>` en el formulario y hacer clic en `Comment :)`.
   - **Resultado esperado**: No aparece ninguna ventana emergente (`alert`). El comentario se muestra exactamente como `<script>alert(1)</script>` en texto plano dentro de la tarjeta.
   - Recargar la página (`F5`) para recuperar comentarios vía `GET /comments`.
   - **Resultado esperado**: Tras recargar, el comentario `<script>alert(1)</script>` vuelve a mostrarse como texto plano inofensivo y **no** se ejecuta ningún script.
3. **Prueba de inyección basada en atributos HTML / manejadores de eventos**:
   - Ingresar `<img src="x" onerror="alert(1)">` y `<svg onload="alert(1)">`.
   - **Resultado esperado**: Ningún script se ejecuta; ambos textos se muestran literalmente como texto plano.
4. **Prueba de validación en backend (si la API Go está ejecutándose)**:
   - Enviar un comentario vacío o de solo espacios:
     ```bash
     curl -i -X POST http://localhost:10017/comments -H "Content-Type: application/json" -d '{"comment":"   "}'
     ```
     **Resultado esperado**: Respuesta `400 Bad Request` (`"comment cannot be empty"`), y cabeceras `X-Content-Type-Options: nosniff` y `X-Frame-Options: DENY`.
   - Enviar cuerpo `null`:
     ```bash
     curl -i -X POST http://localhost:10017/comments -H "Content-Type: application/json" -d 'null'
     ```
     **Resultado esperado**: Respuesta `400 Bad Request` sin caída/pánico del servidor.
