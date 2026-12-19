# Gestionador

Aplicación web en HTML, CSS y JavaScript. No necesita instalación ni servidor.

## Cómo abrirla
Doble clic en `index.html` (recomendado: Microsoft Edge o Google Chrome).

- **Gestionador:** escribe su nombre y entra.
- **Administrador:** clave inicial `admin123`. Cámbiela en *Configuración*.

## Base de datos
Usa **IndexedDB**, la base de datos que viene en el navegador. Tablas:

| Tabla | Contenido |
|---|---|
| `carteras` | empresa, NIT, logo, plantilla de WhatsApp |
| `clientes` | cédula (única por cartera), nombre, teléfono, correo, estado judicial (prejurídico o jurídico), capital, honorarios, IVA |
| `gestiones` | cliente, fecha, tipo de contacto, nota, gestor, acuerdo (fecha y valor) |
| `config` | clave de administrador |...

Los datos se quedan en el navegador y el equipo donde se usan. Descargue un **respaldo** (.json) con frecuencia desde *Configuración*; con ese archivo se restauran los datos o se pasan a otro equipo.

## Funciones
**Administrador**
- Crear, editar y eliminar empresas (con logo y mensaje de WhatsApp propio).
- Agregar, editar y eliminar clientes uno a uno, con su estado judicial: los honorarios se calculan solos sobre el capital (15 % prejurídico, 20 % jurídico) y se pueden ajustar a mano. También se pueden cargar de forma masiva desde un archivo de Excel (**.xls** o **.xlsx**) o CSV. Se lee la primera hoja; el encabezado puede estar debajo de un título. Columnas obligatorias: cédula, nombre y capital; la columna *estado* (prejuridico o juridico) calcula los honorarios cuando vienen vacíos. El botón *Descargar plantilla Excel* da el formato. La lectura de Excel usa SheetJS (`js/vendor/xlsx.full.min.js`, licencia Apache 2.0), incluida en la carpeta, así que funciona sin internet.
- Informe general de la cartera (Excel/CSV o PDF): datos de cada cliente, última gestión y gestiones del mes.
- Informe individual de un cliente (Excel/CSV o PDF) con todo su historial.

**Gestionador**
- Lista de clientes con saldo, última gestión y gestiones del mes; búsqueda y filtros.
- Formulario de gestión: tipo de contacto (Contacto sin acuerdo, Acuerdo, No contacto, Mensaje de voz, WhatsApp, Correo, Investigación) y nota. Si es *Acuerdo*, también fecha y valor.
- Botón **WhatsApp** por cliente: abre WhatsApp con el mensaje ya escrito para ese cliente y lo registra como gestión.

## WhatsApp
El botón abre WhatsApp (web o de escritorio) con el número y el mensaje listos; solo hay que pulsar *Enviar*. El envío 100 % automático, sin abrir WhatsApp, requiere la API de WhatsApp Business (Meta), que es de pago y necesita un servidor.

## Accesibilidad
Navegable con teclado, enlace "Saltar al contenido", foco visible, etiquetas en todos los campos, errores anunciados y ligados a su campo, avisos para lectores de pantalla, tablas con encabezados, contraste AA, respeta "reducir movimiento" y modo de alto contraste de Windows.

## Seguridad
La clave de administrador separa las vistas pero no es una protección fuerte: cualquier persona con acceso al equipo puede ver los datos del navegador. Si varias personas en equipos distintos deben compartir la misma información, el siguiente paso es un servidor con base de datos central.
