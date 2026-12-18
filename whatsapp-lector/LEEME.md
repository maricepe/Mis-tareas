# Lector de WhatsApp → Mis tareas (en tu computador)

Lee SOLO los chats que pongas en `config.json`, saca las tareas con Gemini (tu misma clave de la app) y las pone en Mis tareas para el día de hoy (o el día que digan). No envía mensajes. Funciona mientras el computador esté prendido; si estaba apagado, al prenderlo revisa lo que llegó.

> Es una conexión no oficial (igual que WhatsApp Web). Como solo lee, el riesgo es bajo, pero existe.

## Una sola vez
1. Instala **Node.js LTS** desde nodejs.org (siguiente, siguiente).
2. Descomprime esta carpeta donde quieras (en Windows, por ejemplo `C:\Users\maria\CLAUDE\whatsapp-lector`).
3. **Clave de Firebase**: consola de Firebase → ⚙︎ Configuración del proyecto → Cuentas de servicio → *Generar nueva clave privada*. Guarda el archivo en la carpeta con el nombre `clave-firebase.json`. (No la compartas.)
4. Copia `config.ejemplo.json` como `config.json` y escribe los nombres de tus 3 chats tal como salen en WhatsApp (o el número con 57 adelante). El `uid` lo puedes dejar así: se busca solo.
   - Si no sabes cómo se llaman exacto: abre una terminal en la carpeta y escribe `npm run chats`; cada mensaje que llegue muestra el nombre del chat.
5. Doble clic en **iniciar.bat** (Windows) o **iniciar.command** (Mac; la primera vez clic derecho → Abrir). Sale un código QR: en el celular WhatsApp → Ajustes → Dispositivos vinculados → Vincular un dispositivo → escanéalo.

## Que arranque solo al prender el computador
Windows: `Win + R` → escribe `shell:startup` → pega ahí un **acceso directo** a `iniciar.bat`.
Mac: Ajustes del Sistema → General → Ítems de inicio → + → `iniciar.command`.

## Cómo se ve en la app
Cada tarea queda con la nota `WhatsApp · <chat>: "<mensaje>"` y aparece en Hoy. Espera 2 minutos después del último mensaje de cada chat para leerlos juntos (se cambia en `esperaSegundos`).
