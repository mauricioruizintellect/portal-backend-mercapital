import { LightningElement, api, wire } from "lwc";
import getResumen from "@salesforce/apex/ResumenPortafolioController.getResumen";

const PALETA_COLORES = [
  "#01456A",
  "#2E6F95",
  "#5B9BC4",
  "#89C2E0",
  "#CA8501",
  "#E0A93D",
  "#F0CD85"
];
const RADIO_DONUT = 80;
const CIRCUNFERENCIA_DONUT = 2 * Math.PI * RADIO_DONUT;

export default class ResumenPortafolio extends LightningElement {
  @api recordId = null;

  resumen;
  error;
  isLoading = true;
  tooltipVisible = false;
  tooltipTexto = "";
  tooltipStyle = "";

  @wire(getResumen, { accountId: "$recordId" })
  wiredResumen({ data, error }) {
    this.isLoading = false;
    if (data) {
      this.error = undefined;
      this.resumen = data;
    } else if (error) {
      this.resumen = undefined;
      this.error = "No se pudo cargar el resumen del portafolio.";
    }
  }

  get tieneResumen() {
    return !!this.resumen;
  }

  get tituloFormateado() {
    const fecha = this.resumen && this.resumen.fechaCorte;
    return fecha
      ? `Resumen del Portafolio al ${this.formatearFecha(fecha)}`
      : "Resumen del Portafolio";
  }

  formatearFecha(fecha) {
    const [anio, mes, dia] = fecha.split("-");
    return `${dia}/${mes}/${anio}`;
  }

  get mostrarVacio() {
    return (
      !this.isLoading &&
      !this.error &&
      (!this.resumen ||
        this.resumen.capitalInvertido === null ||
        this.resumen.capitalInvertido === undefined)
    );
  }

  get capitalInvertidoFormateado() {
    return this.formatearMonto(this.resumen && this.resumen.capitalInvertido);
  }

  get liquidezDisponibleFormateada() {
    return this.formatearMonto(this.resumen && this.resumen.liquidezDisponible);
  }

  get montoTotalFormateado() {
    return this.formatearMonto(this.resumen && this.resumen.montoTotal);
  }

  get rendimientoFormateado() {
    const valor = this.resumen && this.resumen.rendimientoPonderado;
    if (valor === null || valor === undefined) {
      return "Sin datos";
    }
    return `${new Intl.NumberFormat("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor)}%`;
  }

  get porTipo() {
    return this.construirSegmentos(this.resumen && this.resumen.porTipo);
  }

  get porPlazo() {
    return this.construirSegmentos(this.resumen && this.resumen.porPlazo);
  }

  get porEmisor() {
    return this.construirSegmentos(this.resumen && this.resumen.porEmisor);
  }

  get porSector() {
    return this.construirSegmentos(this.resumen && this.resumen.porSector);
  }

  construirSegmentos(segmentos) {
    if (!segmentos || segmentos.length === 0) {
      return { items: [], total: this.formatearMonto(0) };
    }

    const segmentosOrdenados = [...segmentos].sort(
      (a, b) => (b.valor || 0) - (a.valor || 0)
    );
    const total = segmentosOrdenados.reduce(
      (suma, segmento) => suma + (segmento.valor || 0),
      0
    );
    let longitudAcumulada = 0;
    const items = segmentosOrdenados.map((segmento, indice) => {
      const porcentaje = total > 0 ? (segmento.valor / total) * 100 : 0;
      const color = PALETA_COLORES[indice % PALETA_COLORES.length];
      const valorFormateado = this.formatearMonto(segmento.valor);
      const longitudTrazo = (porcentaje / 100) * CIRCUNFERENCIA_DONUT;
      const item = {
        key: `${segmento.etiqueta}-${indice}`,
        etiqueta: segmento.etiqueta,
        valor: valorFormateado,
        porcentaje: porcentaje.toFixed(1),
        colorStyle: `background-color: ${color};`,
        color,
        dasharray: `${longitudTrazo} ${CIRCUNFERENCIA_DONUT - longitudTrazo}`,
        dashoffset: -longitudAcumulada,
        tooltip: `${segmento.etiqueta}: ${valorFormateado} (${porcentaje.toFixed(1)}%)`
      };
      longitudAcumulada += longitudTrazo;
      return item;
    });

    return {
      items,
      total: this.formatearMonto(total)
    };
  }

  handleSegmentoMouseEnter(event) {
    this.tooltipTexto = event.currentTarget.dataset.tooltip;
    this.tooltipVisible = true;
    this.posicionarTooltip(event);
  }

  handleSegmentoMouseMove(event) {
    this.posicionarTooltip(event);
  }

  handleSegmentoMouseLeave() {
    this.tooltipVisible = false;
  }

  posicionarTooltip(event) {
    const desplazamiento = 14;
    this.tooltipStyle = `left: ${event.clientX + desplazamiento}px; top: ${event.clientY + desplazamiento}px;`;
  }

  formatearMonto(monto) {
    if (monto === null || monto === undefined) {
      return "$0";
    }
    return new Intl.NumberFormat("es-EC", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2
    }).format(monto);
  }
}
