# OpenCLI

[English](README.md) · [简体中文](README.zh.md) · [日本語](README.ja.md) · Español

Antes de instalar la versión 0.3.3, actualiza Dory Desktop a una versión compatible con `driver.browserSites`. Dory pide permiso al usar cada sitio por primera vez en una sesión de trabajo. Si lo deniegas, no se cambia automáticamente a Chrome. Es posible que debas volver a iniciar sesión. Se conservan los formatos de las conexiones y las capturas existentes.

La interfaz en chino muestra primero Bilibili y Zhihu y selecciona los vídeos populares de Bilibili. En los demás idiomas se seleccionan los destacados de Hacker News. Una captura seleccionada tiene prioridad. La recopilación no se inicia automáticamente.

Fuente de datos local para Dory Desktop en Mac con Apple Silicon. Recopila datos de Hacker News, Bilibili y Zhihu. Consulta las capturas y exporta los resultados en CSV o JSON.

OpenCLI 2.1.0 viene incluido. En Dory Desktop actualizado puedes elegir la carpeta para CSV o JSON, crear una tabla o añadir filas en una conexión existente y crear un archivo SQLite o DuckDB. Puedes desmarcar la opción de crear una conexión. En Dory Desktop actualizado, Bilibili y Zhihu usan Chromium integrado por defecto. Inicia sesión, cierra la ventana y vuelve a recopilar. Puedes borrar los datos del sitio para esta conexión. Solo el modo Chrome externo requiere Browser Bridge. Instala el archivo .doryapp sin firmar desde el centro de aplicaciones, autoriza el controlador nativo y selecciona una carpeta APFS con permiso de escritura. Las búsquedas y los resultados se guardan sin cifrar.

Para desarrollar con Node.js 24, ejecuta `npm ci` y `npm run preview -- --locale es`. Usa Ctrl+C para detener la vista previa.
