# Portafolio Web — Miguel López León

![Vista previa del portafolio de Miguel López León](./og-image.png)

Web personal y portafolio profesional multipágina desarrollado con **HTML5, CSS3 y JavaScript puro** (sin frameworks ni paso de build), publicado en GitHub Pages.

- **Web en vivo:** https://milogades.github.io/MigueLopez.github.io/
- **Próximo dominio:** `miguellopezleon.es`
- **LinkedIn:** https://www.linkedin.com/in/miguel-l%C3%B3pez-le%C3%B3n-2a3794136/

---

## Características

- **Arquitectura multipágina:** Inicio, Portafolio (con filtros por tecnología y contador dinámico), Currículum y Contacto.
- **Internacionalización (ES / EN):** traducción dinámica con atributos `data-i18n` y `data-i18n-ph`, persistida en `localStorage` junto al atributo `lang`.
- **Modo claro y oscuro:** conmutación instantánea sin parpadeo inicial, guardada en `localStorage`.
- **Formulario de contacto funcional:** envío asíncrono mediante `fetch` a Web3Forms con estados visuales de envío, éxito y error.
- **Accesibilidad y SEO:** navegación por teclado (`:focus-visible`), `aria-live`, `aria-label`, favicon SVG y etiquetas Open Graph / Twitter Card.
- **4 proyectos con demo interactiva en vivo:**
  1. **Catálogo de Películas (TMDB):** consumo en paralelo de la API de TMDB con `Promise.all` y manejo de errores.
  2. **Catálogo de Películas (Manual):** maquetación editorial responsive en HTML y CSS puro.
  3. **Lista de la Compra Interactiva:** buscador, contadores de unidades y exportación directa a WhatsApp.
  4. **Catálogo de Videojuegos:** comparativa de rankings (IMDb, Vandal y Metacritic PS5) con pestañas interactivas.

---

## Tecnologías

- HTML5 semántico
- CSS3 (Grid, Flexbox, variables, diseño responsive, modo oscuro)
- JavaScript ES6+ (`fetch`, `Promise.all`, `localStorage`, DOM)
- APIs externas: TMDB API y Web3Forms

---

## Estructura del proyecto

```text
├── index.html                  # Página principal (hero, experiencia, habilidades y proyectos)
├── portafolio.html             # Galería de proyectos con filtros y contador
├── curriculum.html             # Experiencia, formación, habilidades e idiomas
├── contacto.html               # Formulario Web3Forms y enlaces de contacto
├── styles.css                  # Estilos globales, modo oscuro y responsive
├── extra.js                    # Idioma ES/EN, tema oscuro/claro, contador y formulario
├── filtros.js                  # Filtrado de proyectos por tecnología
├── catalogo.html               # Demo: Catálogo de películas manual
├── catalogo-api.html / .js     # Demo: Catálogo de películas con API TMDB
├── catalogo.css                # Estilos de los catálogos de películas
├── lista-compra.html           # Demo: Lista de la compra interactiva
├── catalogo-videojuegos.html   # Demo: Comparativa de videojuegos
├── favicon.svg                 # Favicon vectorial MLL
└── og-image.png                # Imagen de vista previa Open Graph (1200×630)
```

---

## Autor

**Miguel López León** — Desarrollador Web (CFGS DAW) · Cádiz, España  
📧 [milo.gadir@gmail.com](mailto:milo.gadir@gmail.com)
