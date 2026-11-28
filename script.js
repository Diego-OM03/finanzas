import { db } from "./firebase.js";
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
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

// Control de edición
let idEditando = null;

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

// ---------- Modo edición ----------
function salirDeEdicion() {
  idEditando = null;
  form.reset();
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
        tipo
      });
    } else {
      await addDoc(collection(db, "transacciones"), {
        descripcion,
        monto,
        tipo,
        fecha: new Date().toISOString()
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

// ---------- Cargar datos ----------
function cargarDatos() {
  mostrarLoader();

  const q = query(
    collection(db, "transacciones"),
    orderBy("fecha", "desc"),
    limit(20)
  );

  onSnapshot(
    q,
    (snapshot) => {
      tabla.innerHTML = "";
      transacciones.clear();

      let ingresosC = 0; // en centavos
      let gastosC = 0;

      const fragment = document.createDocumentFragment();

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        transacciones.set(docSnap.id, data);

        const esIngreso = data.tipo === "ingreso";
        const fila = document.createElement("tr");

        // Descripción (textContent evita inyectar HTML)
        const tdDesc = document.createElement("td");
        tdDesc.dataset.label = "Descripción";
        tdDesc.className = "col-desc";
        tdDesc.textContent = data.descripcion;

        // Monto
        const tdMonto = document.createElement("td");
        tdMonto.dataset.label = "Monto";
        tdMonto.className = "col-monto " + (esIngreso ? "positivo" : "negativo");
        tdMonto.textContent = (esIngreso ? "+ " : "- ") + formatear(data.monto);

        // Tipo (etiqueta de color)
        const tdTipo = document.createElement("td");
        tdTipo.dataset.label = "Tipo";
        const badge = document.createElement("span");
        badge.className = "badge " + (esIngreso ? "badge-ingreso" : "badge-gasto");
        badge.textContent = esIngreso ? "Ingreso" : "Gasto";
        tdTipo.appendChild(badge);

        // Acciones
        const tdAcc = document.createElement("td");
        tdAcc.dataset.label = "Acciones";
        tdAcc.className = "col-acciones";
        tdAcc.innerHTML = `
          <button class="btn-editar" data-id="${docSnap.id}" title="Editar">✏️</button>
          <button class="btn-eliminar" data-id="${docSnap.id}" title="Eliminar">🗑️</button>
        `;

        fila.append(tdDesc, tdMonto, tdTipo, tdAcc);
        fragment.appendChild(fila);

        if (esIngreso) ingresosC += aCentavos(data.monto);
        else gastosC += aCentavos(data.monto);
      });

      tabla.appendChild(fragment);
      vacio.hidden = snapshot.size > 0;

      const balanceC = ingresosC - gastosC;
      ingresosEl.textContent = formatear(ingresosC / 100);
      gastosEl.textContent = formatear(gastosC / 100);
      balanceEl.textContent = formatear(balanceC / 100);

      tarjetaBalance.classList.toggle("balance-negativo", balanceC < 0);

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

    idEditando = id;
    formTitulo.textContent = "Editando transacción";
    btnGuardar.textContent = "Guardar cambios";
    btnCancelar.hidden = false;
    form.classList.add("editando");

    form.scrollIntoView({ behavior: "smooth", block: "center" });
    inputDescripcion.focus();
  }
});

// Iniciar
cargarDatos();
