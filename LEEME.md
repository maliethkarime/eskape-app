# Eskape · app del restaurante (fase 1)

App instalable (PWA) que abre y funciona sin internet: POS de mesas, para llevar y domicilio; comandas a cocina y bar; cobro con varios medios de pago y propina voluntaria; apertura y cierre de caja; gastos; dashboard, estado de resultados y punto de equilibrio; usuarios con PIN y permisos por rol; copia de seguridad.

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
| Permiso | Dueño(a) | Administrador(a) | Cajero(a) | Mesero(a) | Cocina |
|---|---|---|---|---|---|
| Tomar pedidos | ✓ | ✓ | ✓ | ✓ | |
| Cobrar, caja | ✓ | ✓ | ✓ | | |
| Anular, descuentos | ✓ | ✓ | | | |
| Productos, gastos, dashboard, ajustes | ✓ | ✓ | | | |
| Usuarios | ✓ | | | | |
| Pantalla de cocina | ✓ | ✓ | ✓ | | ✓ |

## Pendiente
- Fase 2: inventario, compras, recetas que descuentan insumos, mermas, desperdicios y conteos.
- Fase 3: documento equivalente electrónico POS / factura electrónica DIAN mediante proveedor tecnológico.
