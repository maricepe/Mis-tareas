# Puente de correo y calendario (uno por cada cuenta)

Hazlo una vez en cada cuenta de Google (Mariana, Cabrona, Aetheron Labs, Daimond Studio…).
La primera que conectes en la app es la principal: ahí se crean tus avisos de Google Calendar.

1. Entra a https://script.google.com con ESA cuenta y toca **Nuevo proyecto**. Ponle de nombre "Puente Mis tareas".
2. Borra lo que hay en `Código.gs` y pega todo el contenido de `Code.gs`.
3. A la izquierda, en **Servicios (+)**, agrega **Google Calendar API**.
4. Arriba elige la función `autorizar` y toca **Ejecutar**. Acepta los permisos
   (si dice "Google no verificó esta app": Configuración avanzada › Ir a Puente Mis tareas).
5. **Implementar › Nueva implementación › Aplicación web**.
   Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier persona**. Toca Implementar.
6. Copia la URL que termina en `/exec` y pégala en la app: Ajustes ⚙︎ › + Agregar cuenta.

La URL es como una llave: no la compartas.
Si Aetheron es una cuenta de empresa y no te deja elegir "Cualquier persona", el administrador lo tiene bloqueado; en ese caso usa el reenvío a tu Gmail.
