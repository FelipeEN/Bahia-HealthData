/* Consulta HTTP e trilha de auditoria da sessão. */
(() => {
  const { sources } = window.BahiaHealthData.config;

  const safeUrl = raw => {
    try {
      const url = new URL(raw);
      url.username = "";
      url.password = "";
      for (const key of [...url.searchParams.keys()]) {
        if (/token|key|secret|auth|pass|credential|signature/i.test(key)) url.searchParams.set(key, "[REDACTED]");
      }
      return url.toString();
    } catch { return "[URL inválida]"; }
  };

  const safePreview = value => {
    const scrub = (v, depth = 0) => {
      if (depth > 3) return "[profundidade limitada]";
      if (Array.isArray(v)) return v.slice(0, 2).map(x => scrub(x, depth + 1));
      if (v && typeof v === "object") {
        return Object.fromEntries(Object.entries(v).slice(0, 16).map(([k, x]) => [
          k, /token|key|secret|auth|pass|credential|email|phone|cpf|patient|paciente|address|endereco/i.test(k)
            ? "[REDACTED]" : scrub(x, depth + 1)
        ]));
      }
      return typeof v === "string" ? v.slice(0, 120) : v;
    };
    try { return JSON.stringify(scrub(value)).slice(0, 900); }
    catch { return "[prévia indisponível]"; }
  };

  function buildUrl(template, start, end, city) {
    return template
      .replaceAll("{start}", encodeURIComponent(start))
      .replaceAll("{end}", encodeURIComponent(end))
      .replaceAll("{city}", encodeURIComponent(city === "all" ? "BA" : city));
  }

  async function querySource(source, template, filters, signal) {
    const url = template + "?" + new URLSearchParams({inicio:filters.start,fim:filters.end,cidade:filters.city});
    const audit = {
      city: filters.city, disease: source.id, source: source.name, endpoint: safeUrl(url), method: "GET",
      time: new Date().toISOString(), http: null, duration: 0,
      count: null, period: null, geo: null, updated: null,
      preview: null, status: "INDISPONÍVEL", reason: null
    };
    const started = performance.now();
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => timeoutController.abort("timeout"), 45000);
    const combined = new AbortController();
    const abortFromCaller = () => combined.abort(signal.reason || "cancelled");
    if (signal?.aborted) abortFromCaller();
    signal?.addEventListener("abort", abortFromCaller, { once: true });
    const abortFromTimeout = () => combined.abort("timeout");
    timeoutController.signal.addEventListener("abort", abortFromTimeout, { once: true });

    try {
      const response = await fetch(url, {
        method: "GET",
        signal: combined.signal,
        headers: { Accept: "application/json" },
        credentials: "omit"
      });
      audit.http = response.status;
      if (!response.ok) throw Error("Backend HTTP " + response.status);
      
      const text = await response.text();
      if (!text.trim()) throw new Error("Resposta vazia.");
      let body;
      try { body = JSON.parse(text); }
      catch { throw new Error("Formato incompatível: a resposta não é JSON."); }

      audit.preview = safePreview(body);
      audit.count=body.recebidos??null;
      audit.period=body.periodoDisponivel?`${body.periodoDisponivel.inicio} a ${body.periodoDisponivel.fim}`:null;
      audit.updated=body.consultado_em;
      if (!body.records?.length && body.status && body.reason) {
        audit.status = body.status;
        audit.reason = body.reason;
        audit.endpoint = body.fonte || audit.endpoint;
        audit.http = body.http || audit.http;
        return {rows:[],diseases:[source.id],audit};
      }
      const parsed = window.BahiaHealthData.normalizeResponse(body, source.id);
      audit.count = body.recebidos ?? parsed.rawCount;
      audit.period = parsed.metadata.period || (parsed.rows.length
        ? `${parsed.rows.map(r => r.day).sort()[0]} a ${parsed.rows.map(r => r.day).sort().at(-1)}`
        : null);
      audit.updated = parsed.metadata.updated;
      audit.geo = parsed.baCount ? "Bahia (BA)" : "Recorte Bahia não encontrado";

      if (!parsed.rawCount) throw new Error("A fonte retornou zero registros; não há indicador disponível.");
      if (!parsed.baCount) throw new Error("Recorte Bahia não encontrado na resposta.");
      if (!parsed.recognized) throw new Error("Nenhum registro compatível com doença, data e casos foi reconhecido.");

      const selected = parsed.rows;
      const diseases = [...new Set(parsed.rows.map(row => row.disease))];
      audit.status = parsed.invalid ? "PARCIAL" : body.status || "PARCIAL";
      audit.reason = parsed.invalid ? (body.reason || "") + " Registros rejeitados pelo normalizador: " + parsed.invalid : body.reason;
      audit.endpoint = body.fonte || audit.endpoint;
      audit.updated = body.consultado_em;
      return { rows: selected, diseases, audit };
    } catch (error) {
      audit.reason = combined.signal.aborted
        ? (combined.signal.reason === "timeout" ? "Timeout após 45 segundos." : "Consulta cancelada.")
        : error instanceof TypeError
          ? "Falha de rede ou CORS: o navegador não disponibilizou a resposta."
          : String(error.message || error).slice(0, 220);
      return { rows: [], diseases: [source.id], audit };
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", abortFromCaller);
      audit.duration = Math.round(performance.now() - started);
    }
  }

  window.BahiaHealthData.api = { querySource, safeUrl };
})();
