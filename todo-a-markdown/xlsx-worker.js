// Las hojas de cálculo se leen aquí, aisladas de la página.
importScripts('lib/xlsx.full.min.js');
onmessage = e => {
  try {
    const wb = XLSX.read(e.data, { type: 'array', cellDates: false, sheetStubs: true, dateNF: 'dd/mm/yyyy' });
    // Fórmulas guardadas sin su resultado: se muestra la fórmula
    for (const n of wb.SheetNames) for (const k in wb.Sheets[n]) { const c = wb.Sheets[n][k]; if (k[0] !== '!' && c.f && (c.t === 'z' || c.v === undefined || (c.v === '' && !c.w))) { c.t = 's'; c.v = c.w = '=' + c.f; } }
    postMessage({ sheets: wb.SheetNames.map(n => ({
      name: n,
      rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, dateNF: 'dd/mm/yyyy', defval: '', blankrows: false })
    })) });
  } catch (err) { postMessage({ error: String(err.message || err) }); }
};
