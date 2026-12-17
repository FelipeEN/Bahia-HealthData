/* Normalizador do contrato JSON documentado em index.html.
   APIs com outros esquemas precisam de adaptadores próprios e documentados. */
(() => {
  const category = value => {
    const s = String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    if (["dengue","chikungunya","zika"].includes(s)) return s;
    return null;
  };

  function normalizeResponse(body, sourceId) {
    const list = Array.isArray(body)
      ? body
      : body && ["records", "data", "results", "registros"].map(k => body[k]).find(Array.isArray);
    if (!list) throw new Error("Esquema incompatível: não há array de registros reconhecido.");

    const metadata = {
      period: body?.periodo ?? body?.period ?? null,
      updated: body?.atualizado_em ?? body?.updated_at ?? null
    };
    const rows = [];
    let baCount = 0;
    let invalid = 0;

    for (const item of list) {
      if (!item || typeof item !== "object" || Array.isArray(item)) { invalid++; continue; }
      const uf = String(item.uf ?? item.estado ?? item.state ?? "").trim().toLowerCase();
      if (uf !== "ba" && uf !== "bahia") continue;
      baCount++;

      const disease = category(item.doenca ?? item.disease);
      const rawDate = String(item.data ?? item.date ?? "");
      const day = rawDate.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
      const rawCases = item.casos ?? item.cases;
      const cases = typeof rawCases === "number"
        ? rawCases
        : typeof rawCases === "string" && /^\d+$/.test(rawCases.trim()) ? Number(rawCases) : NaN;

      if (!disease || !day || (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day) || !Number.isSafeInteger(cases) || cases < 0) {
        invalid++;
        continue;
      }

      const city = String(item.municipio ?? item.city ?? "").trim().slice(0, 100);
      const rawDeaths = item.obitos ?? item.deaths;
      const deaths = typeof rawDeaths === "number"
        ? rawDeaths
        : typeof rawDeaths === "string" && /^\d+$/.test(rawDeaths.trim()) ? Number(rawDeaths) : null;
      const lat = item.latitude == null ? NaN : Number(item.latitude);
      const lng = item.longitude == null ? NaN : Number(item.longitude);

      rows.push({
        source: sourceId, disease, day, cases,
        deaths: Number.isSafeInteger(deaths) && deaths >= 0 ? deaths : null,
        city, cityCode: String(item.codigo_ibge ?? ""),
        lat: Number.isFinite(lat) && lat >= -18 && lat <= -8 ? lat : null,
        lng: Number.isFinite(lng) && lng >= -47 && lng <= -36 ? lng : null
      });
    }

    return { rows, rawCount: list.length, baCount, recognized: rows.length, invalid, metadata };
  }

  window.BahiaHealthData.normalizeResponse = normalizeResponse;
})();
