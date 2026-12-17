# Eskape · app del restaurante (versión 2)

App instalable (PWA) que abre y funciona sin internet:
- **Operación:** POS de mesas, para llevar y domicilio; comandas a cocina y bar; cobro con varios medios de pago y propina voluntaria; apertura y cierre de caja.
- **Inventario:** insumos con mínimo, máximo y días de entrega; compras con flete prorrateado (costo puesto en Río Quito) y costo promedio; recetas que descuentan insumos en cada venta; mermas y desperdicios con motivo; conteo físico; kárdex; alertas de faltantes; lista de surtido por proveedor según el ciclo de viajes (copiar para WhatsApp, imprimir o convertir en compra); costo logístico (flete sobre compras).
- **Ventas:** dashboard por periodo, por hora, día de la semana, tipo, medio de pago, mesero y productos (con food cost y margen); exportación CSV.
- **Finanzas:** gastos e ingresos (de contado o a crédito), cuentas por pagar, flujo de caja, estado de resultados y punto de equilibrio con escenarios.
- **Seguridad:** usuarios con PIN, permisos uno por uno y secciones que vuelven a pedir el PIN (Ventas, Finanzas, Usuarios, Ajustes por defecto).

## Marca y diseño
- Logo en vector: `logo.svg` (para fondos oscuros) y `logo-oscuro.svg` (para fondos claros). El ícono de la app instalada es `icon.svg` / `icon-*.png`.
- Colores de la marca: verde bosque `#093018`, crema `#FBE2BA` y verde oliva `#889D4E`. Están como variables al inicio de `styles.css` (`--side`, `--cream`, `--brand*`).
- Tipografías incluidas en la app (funcionan sin internet): Plus Jakarta Sans para títulos y cifras, Inter para el texto.

## Cómo funciona sin internet
- La primera vez se abre con internet. A partir de ahí la app queda guardada en el equipo y abre sin señal.
- Todo lo que se registra se guarda primero en el equipo (IndexedDB) y queda en cola.
- Cuando vuelve la señal, la cola se sube sola a la nube (Supabase) y se descarga lo que hicieron otros equipos.
- Desde cualquier ciudad: abres la misma dirección, eliges "Conectar a mi cuenta en la nube" y ves todo.

## Puesta en marcha
1. Crear un proyecto gratis en https://supabase.com.
2. En Supabase > SQL Editor, pegar y ejecutar `supabase-setup.sql`.
3. En Supabase > Authentication > Users, crear la cuenta del restaurante (correo y contraseña). En Authentication > Sign In / Providers, desactivar "Allow new users to sign up" para que nadie más pueda crear cuentas.
4. Copiar de Project Settings > API (Data API): la **Project URL** y la **anon public key**.
5. Publicar esta carpeta (por ejemplo en GitHub Pages). Debe servirse por https.
6. En la app: Ajustes > Nube > pegar URL, clave pública, correo y contraseña.

## Impresoras
- **Ventana de impresión**: sirve con cualquier impresora instalada en el equipo (Windows, Android con servicio de impresión). Muestra el diálogo de impresión.
- **USB directo / Puerto serie / Bluetooth BLE**: envía ESC/POS directo, sin diálogo, desde Chrome. Se elige la impresora una vez en Ajustes > Este equipo.
- Recibos y comandas pueden ir a impresoras distintas.

## Roles
Además existe el rol **Bodega y compras** (solo inventario). Cada permiso se puede ajustar por persona.

| Permiso | Dueño(a) | Administrador(a) | Cajero(a) | Mesero(a) | Cocina |
|---|---|---|---|---|---|
| Tomar pedidos | ✓ | ✓ | ✓ | ✓ | |
| Cobrar, caja | ✓ | ✓ | ✓ | | |
| Anular, descuentos | ✓ | ✓ | | | |
| Inventario, compras, mermas | ✓ | ✓ | | | |
| Productos, ventas, finanzas, ajustes | ✓ | ✓ | | | |
| Usuarios | ✓ | | | | |
| Pantalla de cocina | ✓ | ✓ | ✓ | | ✓ |

## Pendiente
- Fase 3: documento equivalente electrónico POS / factura electrónica DIAN mediante proveedor tecnológico.
