const fs = require('node:fs');
const path = require('node:path');
module.exports = function (jsonPath) {
  const r = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const out = path.dirname(jsonPath);
  const esc = (x) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  const rows = r.testResults.flatMap((s) =>
    s.assertionResults.map((t) => ({
      ...t,
      file: s.name,
      section: path.basename(path.dirname(s.name)),
    })),
  );
  const ids = [
    ...new Set(rows.map((t) => t.title.match(/UNI-\d+/)?.[0]).filter(Boolean)),
  ];
  const css =
    '<style>body{font:16px Arial,sans-serif;max-width:1200px;margin:36px auto;padding:0 20px;color:#111}table{border-collapse:collapse;width:100%;margin:18px 0}td,th{border:1px solid #ccc;padding:9px;text-align:left;vertical-align:top}th{background:#e2efda}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px Consolas,monospace;background:#f5f5f5;padding:12px}h2{margin-top:32px}.failed{background:#ffe5e5}.passed{background:#eef7e8}a{color:#164a30}</style>';
  const head = (title) =>
    '<!doctype html><html lang="es"><meta charset="utf-8"><title>' +
    esc(title) +
    '</title>' +
    css +
    '<body><h1>' +
    esc(title) +
    '</h1>';
  let html = head('TrifoBet — resultados de pruebas unitarias');
  html +=
    '<p>Ejecución: ' +
    esc(
      new Date(r.startTime).toLocaleString('es-BO', {
        timeZone: 'America/La_Paz',
      }),
    ) +
    ' (America/La_Paz).</p>';
  html +=
    '<p>' +
    r.numTotalTests +
    ' pruebas ejecutables: ' +
    r.numPassedTests +
    ' aprobadas, ' +
    r.numFailedTests +
    ' fallidas y ' +
    r.numPendingTests +
    ' pendientes. ' +
    ids.length +
    ' identificadores de caso; algunos tienen variantes de datos. ' +
    r.numTotalTestSuites +
    ' archivos de prueba.</p>';
  html +=
    '<p>Pruebas nuevas de lógica aislada mediante Jest. Incluyen backend, funciones puras del cliente y del administrador. Supabase, API y proveedores externos son simulados. No son pruebas E2E ni integración real. No se modificó código de negocio ni el plan Word.</p><p><a href="bugs-unitarias.html">Reportes de defectos</a> · <a href="results.json">Resultado Jest completo</a> · <a href="coverage/index.html">Cobertura (generada con --coverage)</a></p>';
  const covPath = path.join(out, 'coverage', 'coverage-summary.json');
  if (fs.existsSync(covPath)) {
    const cov = JSON.parse(fs.readFileSync(covPath, 'utf8')).total;
    html +=
      '<p>Cobertura instrumental del backend src/ (incluye controladores y gateways; excluye módulos, main, pruebas y apuesta-response.dto.ts, que contiene únicamente interfaces TypeScript sin lógica ejecutable): líneas ' +
      cov.lines.pct +
      ' %, ramas ' +
      cov.branches.pct +
      ' %, funciones ' +
      cov.functions.pct +
      ' %. Este porcentaje no expresa cobertura de requisitos ni cobertura de la interfaz.</p>';
  }
  html +=
    '<table><tr><th>Sección</th><th>Total</th><th>Aprobadas</th><th>Fallidas</th></tr>';
  for (const section of [...new Set(rows.map((t) => t.section))].sort()) {
    const group = rows.filter((t) => t.section === section);
    html +=
      '<tr><td>' +
      esc(section) +
      '</td><td>' +
      group.length +
      '</td><td>' +
      group.filter((t) => t.status === 'passed').length +
      '</td><td>' +
      group.filter((t) => t.status === 'failed').length +
      '</td></tr>';
  }
  html += '</table>';
  for (const section of [...new Set(rows.map((t) => t.section))].sort()) {
    html +=
      '<h2>' +
      esc(section) +
      '</h2><table><tr><th>Caso y variante</th><th>Resultado</th><th>Duración</th></tr>';
    for (const t of rows.filter((t) => t.section === section)) {
      html +=
        '<tr class="' +
        esc(t.status) +
        '"><td>' +
        esc(t.title) +
        '</td><td>' +
        esc(t.status) +
        '</td><td>' +
        esc(t.duration) +
        ' ms</td></tr>';
      if (t.failureMessages.length)
        html +=
          '<tr><td colspan="3"><pre>' +
          esc(t.failureMessages.join('\n').replace(/\x1b\[[0-9;]*m/g, '')) +
          '</pre></td></tr>';
    }
    html += '</table>';
  }
  for (const suite of r.testResults.filter(
    (s) => s.status === 'failed' && !s.assertionResults.length,
  ))
    html +=
      '<h2>Error de infraestructura de prueba</h2><pre>' +
      esc(suite.message) +
      '</pre>';
  fs.writeFileSync(
    path.join(out, 'informe-unitarias.html'),
    html + '</body></html>',
  );
  const descriptions = {
    'UNI-152': {
      id: 'BUG-UNI-001',
      title: 'Chicken Road acepta apuestas con importes inválidos',
      priority: 'Alta',
      module: 'Casino / Chicken Road',
      steps:
        'Simular saldo 100. Invocar processBet("7", importe) con 0, -10 y NaN. Revisar respuesta y escritura de saldo.',
      expected:
        'Rechazar cada importe sin modificar saldo ni crear transacción.',
      actual:
        'Devuelve success:true. Con -10 el saldo sube de 100 a 110; con NaN calcula un saldo NaN.',
      source: 'src/chicken_road/chicken_road.service.ts — processBet',
    },
    'UNI-153': {
      id: 'BUG-UNI-002',
      title: 'Nebula acepta apuestas con importes inválidos',
      priority: 'Alta',
      module: 'Casino / Nebula',
      steps:
        'Simular saldo 100. Invocar placeBet("7", importe) con 0, -10 y NaN. Revisar respuesta, sesión y escritura de saldo.',
      expected:
        'Rechazar cada importe sin débito, sesión de apuesta ni transacción.',
      actual:
        'Devuelve success:true y crea sesión. Con -10 el saldo calculado es 110; con NaN el saldo calculado es NaN.',
      source: 'src/nebula/nebula.service.ts — placeBet',
    },
    'UNI-154': {
      id: 'BUG-UNI-003',
      title: 'Chicken Road concatena saldo textual al pagar premio',
      priority: 'Alta',
      module: 'Casino / Chicken Road',
      steps:
        'Simular saldo de base como cadena "90.00". Invocar processResult("7", 10, true). Revisar newBalance y actualización de usuario.',
      expected: 'Sumar 90 + 30 y devolver/persistir el número 120.',
      actual: 'Devuelve y solicita persistir la cadena "90.0030".',
      source: 'src/chicken_road/chicken_road.service.ts — processResult',
    },
    'UNI-155': {
      id: 'BUG-UNI-004',
      title: 'Servicio de perfil acepta fecha no interpretable',
      priority: 'Media',
      module: 'Cliente / Perfil (servicio backend)',
      steps:
        'Simular perfil verificado:false y actualización de base exitosa. Invocar updateProfile(7, {fechaNacimiento:"no-es-fecha"}).',
      expected:
        'Rechazar la fecha antes de solicitar actualización de usuario.',
      actual:
        'La promesa resuelve y se solicita actualizar fecha_nacimiento con "no-es-fecha". Alcance confirmado: servicio unitario; falta validar rechazo en DTO/HTTP/base real.',
      source: 'src/perfil/perfil.service.ts — updateProfile',
    },
  };
  let bugs = head('TrifoBet — reportes de defectos unitarios');
  bugs +=
    '<p>Estado: abiertos, sin corrección de aplicación. Reproducción automatizada aislada con mocks; no se afirma reproducción E2E. Equipo: Suner (líder QA), Rodrigo (QA). Ejecución automatizada por Codex; validación/asignación humana pendiente. Historias relacionadas: consultar matriz del plan; no se inventan identificadores HU.</p>';
  const found = [];
  for (const [id, d] of Object.entries(descriptions)) {
    const failures = rows.filter(
      (t) => t.title.includes(id) && t.status === 'failed',
    );
    if (!failures.length) continue;
    found.push({ ...d, caseId: id, variants: failures.map((t) => t.title) });
    bugs += '<h2>' + esc(d.id + ' — ' + d.title) + '</h2><table>';
    for (const [k, v] of Object.entries({
      Caso: id,
      Módulo: d.module,
      Prioridad: d.priority,
      Estado: 'Abierto',
      Fecha: new Date(r.startTime).toLocaleDateString('es-BO', {
        timeZone: 'America/La_Paz',
      }),
      Entorno:
        process.platform + ' / Node ' + process.version + ' / Jest / mocks',
      Navegador: 'No aplica: prueba unitaria',
      Asignación: 'Pendiente',
      Descripción: d.title,
      'Pasos y datos': d.steps,
      'Resultado esperado': d.expected,
      'Resultado obtenido': d.actual,
      Ubicación: d.source,
      Evidencia: 'results.json y detalle de fallos a continuación',
    }))
      bugs += '<tr><th>' + esc(k) + '</th><td>' + esc(v) + '</td></tr>';
    bugs += '</table>';
    for (const t of failures)
      bugs +=
        '<details open><summary>' +
        esc(t.title) +
        '</summary><pre>' +
        esc(t.failureMessages.join('\n').replace(/\x1b\[[0-9;]*m/g, '')) +
        '</pre></details>';
  }
  const other = rows.filter(
    (t) =>
      t.status === 'failed' &&
      !Object.keys(descriptions).some((id) => t.title.includes(id)),
  );
  if (other.length)
    bugs +=
      '<h2>Fallos adicionales por clasificar</h2><pre>' +
      esc(
        other
          .map((t) => t.fullName + '\n' + t.failureMessages.join('\n'))
          .join('\n\n'),
      ) +
      '</pre>';
  bugs +=
    '<h2>Reproducción</h2><pre>npm run test:unit:qa -- --testNamePattern=UNI-152</pre><p>Cambiar el identificador por el caso que se desea reproducir. Las pruebas fallidas conservan el resultado esperado correcto; el comando retorna código 1 mientras existan defectos.</p>';
  fs.writeFileSync(
    path.join(out, 'bugs-unitarias.html'),
    bugs + '</body></html>',
  );
  fs.writeFileSync(
    path.join(out, 'bugs-unitarias.json'),
    JSON.stringify(found, null, 2),
  );
};
