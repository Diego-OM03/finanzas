import { db } from "./firebase.js";
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  getDocs,
  deleteDoc,
  doc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const form = document.getElementById("form");
const tabla = document.getElementById("tabla-body");
const ingresosEl = document.getElementById("ingresos");
const gastosEl = document.getElementById("gastos");
const balanceEl = document.getElementById("balance");
const tarjetaBalance = document.getElementById("tarjeta-balance");
const loading = document.getElementById("loading-overlay");
const vacio = document.getElementById("vacio");
const formTitulo = document.getElementById("form-titulo");
const btnGuardar = document.getElementById("btn-guardar");
const btnCancelar = document.getElementById("btn-cancelar");

const inputDescripcion = document.getElementById("descripcion");
const inputMonto = document.getElementById("monto");
const inputTipo = document.getElementById("tipo");
const inputFecha = document.getElementById("fecha");
const inputDesde = document.getElementById("pdf-desde");
const inputHasta = document.getElementById("pdf-hasta");
const btnPdf = document.getElementById("btn-pdf");
const btnMas = document.getElementById("btn-mas");
const contador = document.getElementById("contador");

// Control de edición
let idEditando = null;
let fechaOriginal = null; // ISO de la transacción que se está editando

// Cuántos movimientos se ven en la lista (los totales siempre suman TODO)
const POR_PAGINA = 20;
let mostrar = POR_PAGINA;
let ultimoSnapshot = null;

// Datos actuales (para editar sin depender del texto de la tabla)
const transacciones = new Map();

// Loader
const mostrarLoader = () => (loading.style.display = "flex");
const ocultarLoader = () => (loading.style.display = "none");

// ---------- Utilidades de dinero ----------
// Formatea siempre con 2 decimales (ej: 1.234,50)
const formatoMoneda = new Intl.NumberFormat("es-BO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const formatear = (n) => formatoMoneda.format(n);

// Redondea a 2 decimales
const redondear = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Convierte a centavos (entero) para sumar sin errores de decimales
const aCentavos = (n) => Math.round(Number(n) * 100);

// ---------- Fecha y hora ----------
const dos = (n) => String(n).padStart(2, "0");

function fechaHora(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return { fecha: "-", hora: "-" };
  return {
    fecha: `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`,
    hora: `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`
  };
}

// yyyy-mm-dd en hora local (para los <input type="date">)
const aInputFecha = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

// yyyy-mm-ddThh:mm (hora local) para <input type="datetime-local">
const aInputFechaHora = (d) => `${aInputFecha(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;

// Pone la fecha y hora actuales en el formulario (se puede cambiar)
const fechaAhora = () => (inputFecha.value = aInputFechaHora(new Date()));
fechaAhora();

// Convierte lo escrito en el formulario a ISO.
// Si no se tocó el minuto, conserva los segundos originales (ordena mejor).
function fechaDelFormulario() {
  const elegida = new Date(inputFecha.value);
  if (isNaN(elegida)) return null;

  const base = fechaOriginal ? new Date(fechaOriginal) : new Date();
  if (aInputFechaHora(base) === inputFecha.value) return base.toISOString();
  return elegida.toISOString();
}

// Periodo por defecto: del 1 del mes actual a hoy
const hoy = new Date();
inputDesde.value = aInputFecha(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
inputHasta.value = aInputFecha(hoy);

// ---------- Modo edición ----------
function salirDeEdicion() {
  idEditando = null;
  fechaOriginal = null;
  form.reset();
  fechaAhora();
  formTitulo.textContent = "Nueva transacción";
  btnGuardar.textContent = "Agregar";
  btnCancelar.hidden = true;
  form.classList.remove("editando");
}

btnCancelar.addEventListener("click", salirDeEdicion);

// ---------- Guardar / Editar ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const descripcion = inputDescripcion.value.trim();
  const monto = redondear(parseFloat(inputMonto.value));
  const tipo = inputTipo.value;
  const fecha = fechaDelFormulario();

  if (!fecha) {
    alert("Fecha y hora inválidas");
    return;
  }

  if (!descripcion) {
    alert("La descripción es obligatoria");
    return;
  }

  if (isNaN(monto) || monto <= 0) {
    alert("Monto inválido");
    return;
  }

  try {
    mostrarLoader();

    if (idEditando) {
      await updateDoc(doc(db, "transacciones", idEditando), {
        descripcion,
        monto,
        tipo,
        fecha
      });
    } else {
      await addDoc(collection(db, "transacciones"), {
        descripcion,
        monto,
        tipo,
        fecha
      });
    }

    salirDeEdicion();
  } catch (error) {
    console.error(error);
    alert("Error al guardar");
  } finally {
    ocultarLoader();
  }
});

// ---------- Pintar lista y totales ----------
function renderizar() {
  if (!ultimoSnapshot) return;
  const snapshot = ultimoSnapshot;

  tabla.innerHTML = "";
  transacciones.clear();

  let ingresosC = 0; // en centavos
  let gastosC = 0;
  let indice = 0;

  const fragment = document.createDocumentFragment();

  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    const esIngreso = data.tipo === "ingreso";

    // Los totales suman TODOS los movimientos
    if (esIngreso) ingresosC += aCentavos(data.monto);
    else gastosC += aCentavos(data.monto);

    // La lista solo muestra los primeros "mostrar"
    if (indice++ >= mostrar) return;

    transacciones.set(docSnap.id, data);
    const fila = document.createElement("tr");

    const tdFecha = document.createElement("td");
    tdFecha.dataset.label = "Fecha";
    tdFecha.className = "col-fecha";
    const fh = fechaHora(data.fecha);
    tdFecha.textContent = `${fh.fecha} ${fh.hora.slice(0, 5)}`;

    const tdDesc = document.createElement("td");
    tdDesc.dataset.label = "Descripción";
    tdDesc.className = "col-desc";
    tdDesc.textContent = data.descripcion;

    const tdMonto = document.createElement("td");
    tdMonto.dataset.label = "Monto";
    tdMonto.className = "col-monto " + (esIngreso ? "positivo" : "negativo");
    tdMonto.textContent = (esIngreso ? "+ " : "- ") + formatear(data.monto);

    const tdTipo = document.createElement("td");
    tdTipo.dataset.label = "Tipo";
    const badge = document.createElement("span");
    badge.className = "badge " + (esIngreso ? "badge-ingreso" : "badge-gasto");
    badge.textContent = esIngreso ? "Ingreso" : "Gasto";
    tdTipo.appendChild(badge);

    const tdAcc = document.createElement("td");
    tdAcc.dataset.label = "Acciones";
    tdAcc.className = "col-acciones";
    tdAcc.innerHTML = `
      <button class="btn-editar" data-id="${docSnap.id}" title="Editar">✏️</button>
      <button class="btn-eliminar" data-id="${docSnap.id}" title="Eliminar">🗑️</button>
    `;

    fila.append(tdFecha, tdDesc, tdMonto, tdTipo, tdAcc);
    fragment.appendChild(fila);
  });

  tabla.appendChild(fragment);

  const total = snapshot.size;
  const visibles = Math.min(mostrar, total);
  vacio.hidden = total > 0;
  contador.textContent = total > 0 ? `Mostrando ${visibles} de ${total} movimientos` : "";
  btnMas.hidden = total <= mostrar;

  const balanceC = ingresosC - gastosC;
  ingresosEl.textContent = formatear(ingresosC / 100);
  gastosEl.textContent = formatear(gastosC / 100);
  balanceEl.textContent = formatear(balanceC / 100);
  tarjetaBalance.classList.toggle("balance-negativo", balanceC < 0);
}

btnMas.addEventListener("click", () => {
  mostrar += POR_PAGINA;
  renderizar();
});

// ---------- Cargar datos ----------
function cargarDatos() {
  mostrarLoader();

  const q = query(
    collection(db, "transacciones"),
    orderBy("fecha", "desc")
  );

  onSnapshot(
    q,
    (snapshot) => {
      ultimoSnapshot = snapshot;
      renderizar();
      ocultarLoader();
    },
    (error) => {
      console.error(error);
      ocultarLoader();
      alert("No se pudieron cargar los datos");
    }
  );
}

// ---------- Editar / Eliminar ----------
tabla.addEventListener("click", async (e) => {
  const boton = e.target.closest("button[data-id]");
  if (!boton) return;
  const id = boton.dataset.id;

  // Eliminar
  if (boton.classList.contains("btn-eliminar")) {
    if (confirm("¿Eliminar este registro?")) {
      try {
        mostrarLoader();
        await deleteDoc(doc(db, "transacciones", id));
        if (idEditando === id) salirDeEdicion();
      } catch (error) {
        console.error(error);
        alert("Error al eliminar");
      } finally {
        ocultarLoader();
      }
    }
    return;
  }

  // Editar
  if (boton.classList.contains("btn-editar")) {
    const data = transacciones.get(id);
    if (!data) return;

    inputDescripcion.value = data.descripcion;
    inputMonto.value = Number(data.monto).toFixed(2);
    inputTipo.value = data.tipo;
    fechaOriginal = data.fecha;
    inputFecha.value = aInputFechaHora(new Date(data.fecha));

    idEditando = id;
    formTitulo.textContent = "Editando transacción";
    btnGuardar.textContent = "Guardar cambios";
    btnCancelar.hidden = false;
    form.classList.add("editando");

    form.scrollIntoView({ behavior: "smooth", block: "center" });
    inputDescripcion.focus();
  }
});

// ---------- PDF: extracto de cuenta ----------
async function generarPDF() {
  if (!window.jspdf) {
    alert("No se pudo cargar la librería de PDF. Revisa tu conexión a internet.");
    return;
  }
  if (!inputDesde.value || !inputHasta.value) {
    alert("Selecciona el periodo (desde y hasta)");
    return;
  }

  const desde = new Date(inputDesde.value + "T00:00:00");
  const hasta = new Date(inputHasta.value + "T23:59:59.999");
  if (desde > hasta) {
    alert("La fecha 'Desde' no puede ser mayor que 'Hasta'");
    return;
  }

  try {
    mostrarLoader();

    // Todas las transacciones, de la más antigua a la más reciente
    const snap = await getDocs(
      query(collection(db, "transacciones"), orderBy("fecha", "asc"))
    );

    let saldoC = 0;
    let totalDebC = 0, totalCredC = 0, nDeb = 0, nCred = 0;
    const filas = [];

    // Saldo anterior = todo lo ocurrido antes del periodo
    let saldoAnteriorC = 0;
    const delPeriodo = [];
    snap.forEach((d) => {
      const t = d.data();
      const f = new Date(t.fecha);
      const c = aCentavos(t.monto);
      const firmado = t.tipo === "ingreso" ? c : -c;
      if (f < desde) saldoAnteriorC += firmado;
      else if (f <= hasta) delPeriodo.push({ t, c, firmado });
    });

    saldoC = saldoAnteriorC;
    delPeriodo.forEach(({ t, c, firmado }) => {
      saldoC += firmado;
      const { fecha, hora } = fechaHora(t.fecha);
      const esIngreso = t.tipo === "ingreso";
      if (esIngreso) { totalCredC += c; nCred++; } else { totalDebC += c; nDeb++; }
      filas.push([
        fecha,
        hora,
        t.descripcion,
        esIngreso ? "0,00" : "-" + formatear(c / 100),
        esIngreso ? "+" + formatear(c / 100) : "0,00",
        formatear(saldoC / 100)
      ]);
    });

    // ----- Documento (A4 horizontal) -----
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const ancho = pdf.internal.pageSize.getWidth();
    const alto = pdf.internal.pageSize.getHeight();
    const margen = 12;
    const INDIGO = [79, 70, 229];
    const VERDE = [5, 150, 105];
    const ROJO = [225, 29, 72];

    // Banda de título
    pdf.setFillColor(...INDIGO);
    pdf.roundedRect(margen, 10, ancho - margen * 2, 22, 4, 4, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.text("CONTROL DE FINANZAS", margen + 8, 24);
    pdf.setFontSize(16);
    pdf.text("EXTRACTO DE CUENTA", ancho - margen - 8, 24, { align: "right" });

    // Datos del extracto
    const ahora = new Date();
    const gen = fechaHora(ahora.toISOString());
    pdf.setTextColor(30, 41, 59);
    pdf.setFontSize(10);

    pdf.setFont("helvetica", "bold");
    pdf.text("EXPRESADO EN BOLIVIANOS", margen, 42);
    pdf.setFont("helvetica", "normal");
    const fmtInput = (v) => v.split("-").reverse().join("/");
    pdf.text(`PERIODO DEL ${fmtInput(inputDesde.value)} AL ${fmtInput(inputHasta.value)}`, margen, 48);

    pdf.text(`Fecha y Hora: ${gen.fecha} ${gen.hora}`, ancho - margen, 42, { align: "right" });

    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...INDIGO);
    pdf.text(`SALDO ANTERIOR: ${formatear(saldoAnteriorC / 100)}`, ancho - margen, 54, { align: "right" });

    // Tabla
    pdf.autoTable({
      startY: 58,
      margin: { left: margen, right: margen, top: 14, bottom: 16 },
      head: [["FECHA", "HORA", "DESCRIPCIÓN", "DÉBITO", "CRÉDITO", "SALDO"]],
      body: filas.length ? filas : [[{ content: "Sin movimientos en este periodo", colSpan: 6, styles: { halign: "center", textColor: [100, 116, 139] } }]],
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, lineColor: [226, 232, 240], lineWidth: 0.2, textColor: [30, 41, 59] },
      headStyles: { fillColor: INDIGO, textColor: 255, halign: "center", fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: "center", cellWidth: 28 },
        1: { halign: "center", cellWidth: 24 },
        2: { cellWidth: "auto" },
        3: { halign: "right", cellWidth: 30 },
        4: { halign: "right", cellWidth: 30 },
        5: { halign: "right", cellWidth: 32 }
      },
      didParseCell: (data) => {
        if (data.section !== "body" || filas.length === 0) return;
        if (data.column.index === 3 && data.cell.raw !== "0,00") data.cell.styles.textColor = ROJO;
        if (data.column.index === 4 && data.cell.raw !== "0,00") data.cell.styles.textColor = VERDE;
      }
    });

    // Totales (si no caben, pasan a una página nueva)
    let y = pdf.lastAutoTable.finalY + 10;
    if (y > alto - 40) {
      pdf.addPage();
      y = 20;
    }
    const xEtiqueta = ancho - margen - 60;
    const xValor = ancho - margen;
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margen, y - 5, ancho - margen, y - 5);

    pdf.setFontSize(10);
    pdf.setTextColor(...INDIGO);
    const lineas = [
      ["SALDO ACTUAL :", formatear(saldoC / 100)],
      ["TOTAL DÉBITOS :", formatear(totalDebC / 100)],
      ["TOTAL CRÉDITOS :", formatear(totalCredC / 100)],
      ["CANTIDAD DÉBITOS :", String(nDeb)],
      ["CANTIDAD CRÉDITOS :", String(nCred)]
    ];
    lineas.forEach(([etiqueta, valor], i) => {
      pdf.setFont("helvetica", "bold");
      pdf.text(etiqueta, xEtiqueta, y + i * 6, { align: "right" });
      pdf.text(valor, xValor, y + i * 6, { align: "right" });
    });

    // Pie de página en todas las hojas
    const total = pdf.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      pdf.setPage(i);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(120, 130, 145);
      pdf.text(`Página ${i} de ${total}`, margen, alto - 8);
      pdf.text("Generado por Control de Finanzas", ancho / 2, alto - 8, { align: "center" });
    }

    pdf.save(`extracto-${inputDesde.value}_a_${inputHasta.value}.pdf`);
  } catch (error) {
    console.error(error);
    alert("Error al generar el PDF");
  } finally {
    ocultarLoader();
  }
}

btnPdf.addEventListener("click", generarPDF);

// Iniciar
cargarDatos();
