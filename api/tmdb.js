const ENDPOINTS_PERMITIDOS = {
    popular: "/movie/popular",
    top_rated: "/movie/top_rated",
    upcoming: "/movie/upcoming"
};

module.exports = async function handler(req, res) {
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "Método no permitido" });
    }

    const apiKey = process.env.TMDB_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: "Falta configurar TMDB_API_KEY en el servidor" });
    }

    const tipo = req.query.tipo;
    const endpoint = ENDPOINTS_PERMITIDOS[tipo];
    if (!endpoint) {
        return res.status(400).json({ error: "Tipo de listado no válido" });
    }

    try {
        const url = `https://api.themoviedb.org/3${endpoint}?api_key=${encodeURIComponent(apiKey)}&language=es-ES`;
        const respuesta = await fetch(url);

        if (!respuesta.ok) {
            return res.status(respuesta.status).json({ error: `TMDB respondió ${respuesta.status}` });
        }

        const datos = await respuesta.json();
        res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
        return res.status(200).json({ results: (datos.results || []).slice(0, 5) });
    } catch (_error) {
        return res.status(502).json({ error: "Error al conectar con TMDB" });
    }
};
