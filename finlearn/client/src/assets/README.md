# Assets de FinLearn

Recursos compartidos de los mockups aprobados. Están dentro de `src/assets` para que Vite resuelva las rutas, incluya solo lo utilizado y genere nombres con hash en producción. No se requieren URLs externas.

| Archivo | Contenido |
| --- | --- |
| `brand/finlearn-logo.png` | Logotipo transparente con loro y nombre. |
| `mascot/parrot-standing-perched.png` | Dos poses transparentes: parado a la izquierda y posado a la derecha. |
| `mascot/parrot-poses.png` | Cuatro poses transparentes: bienvenida arriba izquierda, vuelo arriba derecha, guía abajo izquierda y señalando abajo derecha. |
| `textures/paint-atlas.webp` | Pinturas verde/esmeralda, azul/turquesa y lima/menta, de izquierda a derecha. |
| `fonts/InterVariable.woff2` | Fuente Inter variable, cargada localmente. Licencia en `fonts/Inter-LICENSE.txt`. |

## Importar una imagen

```tsx
import { finlearnLogo, parrotPoses, paintAtlas } from "../../assets"

<img src={finlearnLogo} alt="FinLearn" />
```

`parrotPoses` y `parrotStandingPerched` son hojas con varias poses. Para mostrar solo una, usa las clases de recorte definidas en `src/index.css`:

```tsx
<div className="finlearn-mascot mascot-flight" role="img" aria-label="Loro pirata en vuelo" />
```

Poses: `mascot-standing`, `mascot-perched`, `mascot-welcome`, `mascot-flight`, `mascot-guide`, `mascot-pointing`.

Si la ilustración es decorativa, usa `aria-hidden="true"` en lugar de `role` y `aria-label`. La clase `mascot-outlined` agrega el borde blanco mediante el filtro SVG `#mascot-outline` que contiene `AuthLayout`. Si se reutiliza en otra pantalla, hay que incluir también ese filtro una sola vez en el árbol de la página.

## Pinturas

El atlas mide tres cuadrados de ancho. Los recortes CSS actuales usan `background-size: 300% 100%`, con posiciones `left center`, `center center` y `right center`.

Para barras de progreso **no estires el atlas a la altura de la barra**: escala cada cuadrado conservando su proporción y recorta una franja con `overflow: hidden`. Así se evita el efecto de líneas estiradas de los primeros mockups.

## Componentes de autenticación

- `components/auth/AuthLayout.tsx`: cabecera, bienvenida pictórica y contenedor responsive del formulario.
- `components/auth/AuthField.tsx`: etiqueta, input, mensaje de error, ayuda y visibilidad de contraseña.
- Colores y estilos comunes: `src/index.css`, variables `--finlearn-*`.

Los formularios conservan los servicios de registro/login, el almacenamiento de sesión y la redirección existentes. No incluyen recuperación de contraseña porque ese endpoint todavía no existe. El contenido de interfaz se mantiene en inglés conforme a `finlearn/CLAUDE.md`.
