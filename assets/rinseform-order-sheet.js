// Order sheet (.xlsx) and Shiplifier copy text for Admin > Orders.
// Runs only in the signed-in admin's browser; customer data is never uploaded.
(function (root) {
  'use strict';

  var COLORS = ['grey', 'black', 'pink'];
  var COLUMNS = [
    ['Order number', 15], ['Order date (UAE)', 18], ['Ship now?', 11], ['Customer name', 24], ['Phone', 17], ['Email', 30],
    ['Address', 42], ['Apartment / villa', 20], ['City', 16], ['Emirate', 18], ['Country', 22],
    ['What they ordered', 40], ['Grey sets', 10], ['Black sets', 10], ['Pink sets', 10], ['Total sets', 10],
    ['Products (AED)', 14], ['Delivery (AED)', 14], ['Total (AED)', 12], ['Refunded (AED)', 14],
    ['Payment', 16], ['Paid on (UAE)', 18], ['Order status', 14], ['Delivery status', 16],
    ['Shiplifier ID', 18], ['Tracking number', 22], ['Customer note', 34], ['My notes', 34], ['Type', 14]
  ];

  function text(value) {
    // Remove characters that are not allowed in an Excel file.
    return String(value === null || value === undefined ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/g, function (char, index, all) {
      var code = char.charCodeAt(0);
      if (code >= 0xd800 && code <= 0xdbff) { var next = all.charCodeAt(index + 1); return next >= 0xdc00 && next <= 0xdfff ? char : ''; }
      if (code >= 0xdc00 && code <= 0xdfff) { var previous = all.charCodeAt(index - 1); return previous >= 0xd800 && previous <= 0xdbff ? char : ''; }
      return '';
    }).trim();
  }

  function words(value) {
    var label = text(value).replace(/_/g, ' ');
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function uaeDate(value) {
    var date = value ? new Date(value) : null;
    if (!date || isNaN(date)) return '';
    // The UAE is UTC+4 all year.
    return new Date(date.getTime() + 4 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  }

  function items(order) { return Array.isArray(order.line_items) ? order.line_items : []; }
  function quantity(item) { return Number(item && item.quantity) || 1; }
  function money(value) { return Math.round((Number(value) || 0) * 100) / 100; }
  function fullName(order) { return text(text(order.first_name) + ' ' + text(order.last_name)); }
  function isTest(order) { return order.source === 'stripe_sandbox'; }
  function email(order) { return text(order.contact).indexOf('@') > 0 ? text(order.contact) : ''; }
  function phone(order) { return text(order.phone) || (email(order) ? '' : text(order.contact)); }

  function itemText(order) {
    return items(order).map(function (item) { return quantity(item) + ' x ' + (text(item.name) || text(item.id) || 'RinseForm set'); }).join(', ');
  }

  function totalSets(order) { return items(order).reduce(function (sum, item) { return sum + quantity(item); }, 0); }

  function shipNow(order, job) {
    if (isTest(order)) return 'No';
    if (order.payment_status !== 'paid') return 'No';
    if (Number(order.refunded_total) > 0 || Number(order.refund_pending_total) > 0 || order.refund_attention_required) return 'Check refund';
    if (['shipped', 'completed', 'cancelled'].indexOf(order.status) !== -1) return 'No';
    if (['shipped', 'delivered', 'cancelled'].indexOf(order.fulfillment_status) !== -1) return 'No';
    if (job && job.shipment_id) return 'Booked';
    return 'YES';
  }

  function orderRow(order, job) {
    var counts = COLORS.map(function (color) {
      return items(order).reduce(function (sum, item) {
        return sum + (new RegExp('(^|[^a-z])' + color + '([^a-z]|$)', 'i').test(text(item.id) || text(item.name)) ? quantity(item) : 0);
      }, 0);
    });
    return [
      text(order.order_number), uaeDate(order.created_at), shipNow(order, job), fullName(order), phone(order), email(order),
      text(order.address), text(order.apartment), text(order.city), text(order.emirate), text(order.country),
      itemText(order), counts[0], counts[1], counts[2], totalSets(order),
      money(order.subtotal), money(order.shipping_total), money(order.total), money(order.refunded_total),
      words(order.payment_status), uaeDate(order.paid_at), words(order.status), words(order.fulfillment_status),
      text(job && job.shipment_id), text(job && job.tracking_number), text(order.customer_notes), text(order.admin_notes),
      isTest(order) ? 'Test order' : 'Customer'
    ];
  }

  function shippingText(order) {
    return [
      ['Reference', order.order_number], ['Name', fullName(order)], ['Phone', phone(order)], ['Email', email(order)],
      ['Address 1', order.address], ['Address 2', order.apartment], ['City', order.city], ['Emirate', order.emirate], ['Country', order.country],
      ['Items', itemText(order)], ['Total sets', totalSets(order)], ['Order value', 'AED ' + money(order.total).toFixed(2)],
      ['Cash on delivery', 'No'], ['Delivery note', order.customer_notes]
    ].filter(function (line) { return text(line[1]); }).map(function (line) { return line[0] + ': ' + text(line[1]).replace(/\s*\n\s*/g, ', '); }).join('\n');
  }

  function escapeXml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function columnName(index) {
    var name = '';
    for (index += 1; index; index = Math.floor((index - 1) / 26)) name = String.fromCharCode(65 + (index - 1) % 26) + name;
    return name;
  }

  function cell(value, column, row, header) {
    var ref = columnName(column) + row;
    if (typeof value === 'number') return '<c r="' + ref + '" s="' + (column >= 16 && column <= 19 ? 3 : 0) + '"><v>' + value + '</v></c>';
    // Text cells keep + in phone numbers and can never run as a formula.
    return '<c r="' + ref + '" t="inlineStr" s="' + (header ? 1 : 2) + '"><is><t xml:space="preserve">' + escapeXml(value.slice(0, 32000)) + '</t></is></c>';
  }

  function sheetXml(rows) {
    var all = [COLUMNS.map(function (column) { return column[0]; })].concat(rows);
    var range = 'A1:' + columnName(COLUMNS.length - 1) + all.length;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + COLUMNS.map(function (column, index) { return '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + column[1] + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + all.map(function (values, index) {
        return '<row r="' + (index + 1) + '">' + values.map(function (value, column) { return cell(value, column, index + 1, index === 0); }).join('') + '</row>';
      }).join('') + '</sheetData><autoFilter ref="' + range + '"/></worksheet>';
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF426B83"/></patternFill></fill></fills>' +
    '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4">' +
    '<xf applyAlignment="1"><alignment vertical="top"/></xf>' +
    '<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="49" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="2" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs></styleSheet>';

  function crc32(bytes) {
    var crc = -1;
    for (var index = 0; index < bytes.length; index += 1) {
      crc ^= bytes[index];
      for (var bit = 0; bit < 8; bit += 1) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }

  // An .xlsx file is a ZIP of XML files. Entries are stored without compression.
  function zip(files) {
    var encoder = new TextEncoder(), parts = [], directory = [], offset = 0, directorySize = 0;
    function header(size, fields) {
      var view = new DataView(new ArrayBuffer(size));
      fields.forEach(function (field) { view[field[1] === 4 ? 'setUint32' : 'setUint16'](field[0], field[2], true); });
      return new Uint8Array(view.buffer);
    }
    files.forEach(function (file) {
      var name = encoder.encode(file[0]), data = encoder.encode(file[1]), crc = crc32(data);
      parts.push(header(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x800], [12, 2, 33], [14, 4, crc], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]]), name, data);
      directory.push(header(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x800], [14, 2, 33], [16, 4, crc], [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [42, 4, offset]]), name);
      offset += 30 + name.length + data.length;
      directorySize += 46 + name.length;
    });
    parts = parts.concat(directory, [header(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, directorySize], [16, 4, offset]])]);
    var output = new Uint8Array(offset + directorySize + 22), position = 0;
    parts.forEach(function (part) { output.set(part, position); position += part.length; });
    return output;
  }

  function workbook(orders, jobs) {
    var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    var packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships';
    var main = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + main + 'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + main + 'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' + main + 'styles+xml"/></Types>'],
      ['_rels/.rels', xml + '<Relationships xmlns="' + packageRels + '"><Relationship Id="rId1" Type="' + office + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', xml + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + office + '"><sheets><sheet name="Orders" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', xml + '<Relationships xmlns="' + packageRels + '"><Relationship Id="rId1" Type="' + office + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + office + '/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', STYLES],
      ['xl/worksheets/sheet1.xml', sheetXml(orders.map(function (order) { return orderRow(order, jobs && jobs[order.id]); }))]
    ]);
  }

  function fileName() { return 'RinseForm-orders-' + uaeDate(Date.now()).slice(0, 10) + '.xlsx'; }

  function download(orders, jobs) {
    var url = URL.createObjectURL(new Blob([workbook(orders, jobs)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = fileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  root.RinseFormOrderSheet = { columns: COLUMNS, orderRow: orderRow, shippingText: shippingText, workbook: workbook, download: download };
})(window);
