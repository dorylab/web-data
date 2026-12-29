# Web Data

[English](README.md) · [简体中文](README.zh.md) · [日本語](README.ja.md) · Español

Instala Web Data desde el centro de aplicaciones en un Mac con Apple Silicon. El identificador oficial es `dory.web-data` y el editor es `dorylab`. Para conservar la conexión local de OpenCLI, usa el paquete de compatibilidad sin firmar de `dist/local/` con el identificador original `local.opencli-studio`. La aplicación oficial requiere crear otra conexión. Elige la carpeta anterior para consultar las capturas existentes.

Antes de instalar la versión 0.5.1, actualiza Dory Desktop a una versión compatible con `driver.browserSites`. Dory pide permiso al usar el navegador integrado en cada sitio por primera vez en una sesión de trabajo. Si lo deniegas, no se cambia automáticamente a Chrome. Es posible que debas volver a iniciar sesión. Se conservan los formatos de las conexiones y las capturas existentes.

La versión 0.5.1 requiere la versión 0.45.0 o posterior del host. Work puede filtrar, seleccionar columnas y paginar las capturas guardadas con `snapshotRows`. Chart y Report conservan el resultado original. Con `latest: true`, la actualización manual lee la última captura local con los mismos parámetros. No abre el navegador ni consulta el sitio. Para obtener datos nuevos, repite la recopilación desde el espacio de trabajo. Knowledge infiere los campos de las capturas y avisa de los cambios. Guarda manualmente los cambios en Markdown.

La interfaz en chino muestra primero Bilibili, Zhihu, Juejin y V2EX y selecciona los vídeos populares de Bilibili. En los demás idiomas se seleccionan los repositorios de GitHub Trending. Una captura seleccionada tiene prioridad. La recopilación no se inicia automáticamente.

Fuente de datos local para Dory Desktop en Mac con Apple Silicon. Ofrece 16 operaciones en 10 sitios. Consulta las capturas y exporta los resultados en CSV o JSON.

Ocho fuentes funcionan sin iniciar sesión. Filtra GitHub Trending por periodo y lenguaje, consulta Hacker News y las novedades de Product Hunt o explora artículos, modelos y conjuntos de datos en Hugging Face. Puedes buscar artículos en arXiv y preguntas en Stack Overflow, filtrar por categoría en Juejin y elegir temas populares o recientes en V2EX.

OpenCLI 2.1.0 viene incluido. En Dory Desktop actualizado puedes elegir la carpeta para CSV o JSON, crear una tabla o añadir filas en una conexión existente y crear un archivo SQLite o DuckDB. Puedes desmarcar la opción de crear una conexión. En Dory Desktop actualizado, Bilibili y Zhihu usan Chromium integrado por defecto. Inicia sesión, cierra la ventana y vuelve a recopilar. Puedes borrar los datos del sitio para esta conexión. Solo el modo Chrome externo requiere Browser Bridge. Autoriza el controlador nativo y selecciona una carpeta APFS con permiso de escritura. Las búsquedas y los resultados se guardan sin cifrar.

Para desarrollar con Node.js 24, ejecuta `npm ci` y `npm run preview -- --locale es`. Usa Ctrl+C para detener la vista previa.

Ejecuta `npm ci` y `npm run dev -- --desktop --channel beta`. Autoriza el proyecto en Dory Beta. Elige Datos de ejemplo o Datos reales en la cabecera. Los enlaces de ejemplo son ficticios. Pulsa Recopilar para consultar el sitio. Las capturas reales se guardan por separado en `fixtures/data/opencli-studio/live/`. Si tu versión no admite el navegador integrado en desarrollo, elige Chrome externo con Browser Bridge. La vista previa del navegador solo usa ejemplos.
