# Atajos de iOS

Lance escenas de Gladys desde la app **Atajos** del iPhone, el iPad, el Mac y el Apple Watch, y
por tanto con **Siri** («Oye Siri, BuenasNoches»), desde la pantalla de inicio, el centro de
control o una automatización de iOS (alarma detenida, conexión CarPlay, etiqueta NFC…). El atajo
llama a Gladys con la acción «Obtener contenido de URL»; Gladys activa el disparador de escena
«Atajo recibido», con el nombre del atajo, un texto y un número. Una escena puede incluso
responder: el atajo recibe el texto de vuelta, y Siri lo dice.

> Desarrollada sin el hardware: sus comentarios son bienvenidos. La integración se ha escrito y
> probado con las solicitudes que envía la app Atajos, sin un iPhone a mano. Cuéntenos cómo va en
> [GitHub](https://github.com/guim31/gladys-raccourcis-ios/issues).

## Lo que necesita

- Gladys 5.2 o posterior.
- Un iPhone, iPad, Mac o Apple Watch con la app Atajos (incluida desde iOS 13).
- En casa: el teléfono en la misma red que Gladys (Wi-Fi de la casa). Fuera de casa: Gladys Plus,
  una VPN o un proxy inverso (vea «Fuera de casa» más abajo).

## Primeros pasos

### 1. Instalar la integración

Integraciones → busque «iOS Shortcuts» → Instalar. La integración inicia un segundo contenedor
pequeño, `receiver`, que escucha los atajos en un puerto elegido por Gladys.

### 2. Elegir un token

En la configuración de la integración, elija un **token secreto** de 12 caracteres como mínimo
(letras y cifras, sin espacios: va en una URL) y guarde. Cada atajo lo envía; una solicitud sin
él se rechaza.

### 3. Crear el atajo

La pantalla de configuración muestra la URL que debe usar, con la dirección y el puerto de su
Gladys, por ejemplo `http://192.168.1.20:41235/shortcut`. En la app Atajos:

1. Toque **+** (nuevo atajo) y póngale un nombre, por ejemplo **BuenasNoches**.
2. **Añadir acción** → busque **Obtener contenido de URL** (Get Contents of URL).
3. En el campo URL, escriba la URL de la pantalla de configuración seguida de
   `?shortcut=BuenasNoches&token=` y de su token.

Es un atajo completo: ejecútelo, y las escenas cuyo disparador es «Atajo recibido» con el nombre
`BuenasNoches` se inician. La acción muestra la URL en azul, y «Mostrar más» despliega Método,
Encabezados y Cuerpo de la solicitud.

Para enviar un texto o un número, despliegue **Mostrar más**:

1. **Método**: POST.
2. **Cuerpo de la solicitud** (Request Body): JSON.
3. **Añadir campo nuevo** → Texto, clave `shortcut`, valor `BuenasNoches`; lo mismo para `text`
   (por ejemplo la variable de una acción «Dictar texto» colocada antes) y, como Número,
   `number`.

El token puede quedarse en la URL (`?token=…`), ir en un campo de Texto `token`, o en un
encabezado `Authorization` con el valor `Bearer` seguido de un espacio y del token.

### 4. Pedírselo a Siri

Siri ejecuta un atajo por su nombre: «Oye Siri, BuenasNoches». El atajo aparece también en el
widget de Atajos, en el Apple Watch y en las automatizaciones de la app Atajos (pestaña
Automatización → +), que lo ejecutan ante un evento del teléfono.

## Parámetros

| Parámetro  | Dónde                       | Qué                                                                |
| ---------- | --------------------------- | ------------------------------------------------------------------ |
| `shortcut` | consulta, JSON o formulario | Nombre del atajo, obligatorio, 100 caracteres como máximo          |
| `text`     | consulta, JSON o formulario | Texto libre (una frase dictada…), cortado a 1000 caracteres        |
| `number`   | consulta, JSON o formulario | Un número; `21.5` y `21,5` se leen ambos                           |
| `sender`   | consulta, JSON o formulario | Quién lo ejecuta (una persona, un teléfono), 64 caracteres máximo  |
| `wait`     | consulta, JSON o formulario | Segundos de espera de la respuesta de una escena: 0 (defecto) a 25 |
| `token`    | consulta, JSON o formulario | El token secreto (o el encabezado `Authorization: Bearer <token>`) |

Un nombre con espacios o acentos pasa más fácilmente en el cuerpo JSON que en la URL.

## La respuesta

Gladys responde siempre en JSON, por ejemplo:

```json
{ "ok": true, "shortcut": "BuenasNoches", "text": "Enviado a Gladys.", "answered": false }
```

`text` es lo que el atajo puede mostrar o hacer decir a Siri: añada **Obtener valor del
diccionario** (clave `text`), y luego **Leer texto** (Speak Text) o **Mostrar resultado**. Sin
`wait`, la respuesta llega enseguida con el texto por defecto. Con `wait` (por ejemplo 5 en el
JSON), Gladys mantiene la solicitud abierta hasta que una escena la responda con la acción
«Responder al atajo», y `text` es esa respuesta (`answered` vale entonces `true`). Sin respuesta
en `wait` segundos, vuelve el texto por defecto.

En caso de error, `ok` vale `false`, `error` da el código y `text` la explicación, en el idioma
de la configuración: token ausente (401), `shortcut` ausente o `number` ilegible (400),
demasiados atajos a la vez (429), integración no lista (503).

## Fuera de casa

La URL de la pantalla de configuración solo funciona en la red de la casa.

- **Gladys Plus**: cree una clave Open API en Gladys Plus (Ajustes → Open API) y péguela en el bloque «Webhooks de Gladys Plus», al final de la pantalla de configuración. El bloque muestra entonces una URL pública (contiene su clave Open API de Gladys Plus: guárdela para usted).
  Utilícela en el atajo, seguida de `?token=` y de su token. Los parámetros son los mismos; Gladys
  espera ahí la respuesta de una escena 4 segundos como máximo (`wait` se limita a 4). Una
  respuesta que Gladys no ha podido dar vuelve con el estado 424.
- **VPN** (WireGuard, Tailscale…): la URL de la casa funciona tal cual.
- **Proxy inverso**: exponga el puerto del receptor solo en HTTPS (el token viaja en la solicitud). Todas las solicitudes llegan entonces desde la dirección del proxy: los tokens falsos enviados a él (alrededor de uno por segundo) frenan también sus teléfonos.

La dirección que muestra la pantalla de configuración es la que su navegador usa para llegar a
Gladys: ábrala desde la red de la casa para obtener la dirección local.

## El dispositivo

La integración ofrece un dispositivo, **Atajos de iOS**, en la pestaña Descubrimiento. Una vez
añadido a Gladys, muestra:

- **Último atajo**: el nombre del último atajo recibido, con su remitente si lo envía;
- **Último texto recibido**: el `text` del último atajo que lo envió (cortado a 200 caracteres).

Las escenas no necesitan el dispositivo: el disparador lo lleva todo.

## Panel de control

El widget **Últimos atajos** muestra los cinco últimos atajos recibidos, del más reciente al más
antiguo: su nombre, su hora y su remitente, y una insignia verde cuando una escena respondió. Al
tocar uno se ven su texto y su número. El ajuste «Mostrar el texto y el número» los oculta en un
panel que otras personas ven.

## Escenas

### Disparador

**Atajo recibido**: un atajo ha llamado a Gladys. Filtros: el nombre del atajo y el remitente,
exactos (las mayúsculas cuentan), vacíos para todos. Variables para las acciones: nombre del
atajo, texto recibido, número recibido, remitente y hora.

### Acción

**Responder al atajo**: el texto que el atajo recibe de vuelta, para que Siri lo diga. El texto
acepta las variables de la escena, por ejemplo `Hace {{0.0.last_value}} °C en el salón` tras una
acción que lee el sensor de temperatura. Responde al atajo más antiguo que aún espera, o a aquel cuyo nombre se indica: ponga en ese campo la variable «Nombre del atajo» del disparador para responder exactamente al atajo que inició la escena. El atajo debe enviar `wait`; si no, nadie espera y la acción falla.

### Ideas de escenas

- «Oye Siri, BuenasNoches»: apagar las luces, cerrar las persianas, activar la alarma.
- «Oye Siri, temperatura»: leer el sensor de temperatura y luego «Responder al atajo» con el
  valor; el atajo lo dice.
- Una automatización de iOS «cuando detengo la alarma» ejecuta un atajo `Despertar`: calefacción
  y cafetera.
- Un atajo «Nota para la casa» dicta una frase (Dictar texto) y la envía como `text`: la escena
  la manda como mensaje a la familia, con la variable «Texto recibido».

## Probar sin el teléfono

En la configuración de la integración, la acción **Simular un atajo** activa «Atajo recibido»
como si el teléfono lo hubiera enviado (remitente «Gladys»): suficiente para probar una escena.
Desde un ordenador de la red,
`curl "http://<gladys>:<puerto>/shortcut?shortcut=Test&token=<token>"` hace lo mismo a través
del receptor.

## Solución de problemas

- **El atajo muestra «Token ausente o incorrecto.»**: el token de la URL no es el de la
  configuración (las mayúsculas cuentan).
- **«La integración … no está lista»**: la integración se está iniciando o está detenida;
  compruebe en Integraciones que funciona.
- **No pasa nada y el atajo espera**: el teléfono no está en la red de la casa, o el puerto es
  incorrecto (la pantalla de configuración muestra el correcto cuando la integración funciona).
- **La escena no se inicia**: el nombre del disparador debe ser exactamente el `shortcut`
  enviado; mire el widget, que muestra el nombre recibido.
- **Siri dice «Enviado a Gladys.» en lugar de la respuesta**: añada `wait` al atajo y compruebe
  que la escena llega a «Responder al atajo» en ese tiempo.

## Limitaciones

- Dos atajos por segundo y por teléfono (diez a la vez como máximo); 25 segundos de espera como
  máximo (4 a través de Gladys Plus).
- El nombre del atajo se compara de forma exacta (mayúsculas y acentos cuentan).
- Nada se pone en cola: si Gladys no está accesible, el atajo recibe un error, y sus escenas no
  se inician más tarde.
- La integración no ve quién ejecuta un atajo: envíe `sender` si importa.
- El historial (los 20 últimos atajos, con su texto) se guarda en `/data` de la integración.
