public without sharing class ResumenPortafolioController {

    private static final String TIPO_RENTA_FIJA = 'Renta Fija';
    private static final String TIPO_RENTA_VARIABLE = 'Renta Variable';
    private static final Double PLAZO_CORTO_MAX_DIAS = 360;

    public class ResumenPortafolio {
        @AuraEnabled public Date fechaCorte;
        @AuraEnabled public Decimal capitalInvertido;
        @AuraEnabled public Decimal liquidezDisponible;
        @AuraEnabled public Decimal montoTotal;
        @AuraEnabled public Decimal rendimientoPonderado;
        @AuraEnabled public List<Segmento> porTipo;
        @AuraEnabled public List<Segmento> porPlazo;
        @AuraEnabled public List<Segmento> porEmisor;
        @AuraEnabled public List<Segmento> porSector;
    }

    public class Segmento {
        @AuraEnabled public String etiqueta;
        @AuraEnabled public Decimal valor;
    }

    @AuraEnabled(cacheable=true)
    public static ResumenPortafolio getResumen(Id accountId) {
        ResumenPortafolio resumen = new ResumenPortafolio();
        resumen.porTipo = new List<Segmento>();
        resumen.porPlazo = new List<Segmento>();
        resumen.porEmisor = new List<Segmento>();
        resumen.porSector = new List<Segmento>();

        Id cuentaEfectiva = accountId != null ? accountId : obtenerCuentaDelUsuario();
        if (cuentaEfectiva == null) {
            return resumen;
        }

        Portafolio_Corte__c corte = obtenerUltimoCorte(cuentaEfectiva);
        if (corte == null) {
            return resumen;
        }

        resumen.fechaCorte = corte.Corte__c;
        resumen.capitalInvertido = corte.Monto_Total__c;
        resumen.liquidezDisponible = PortafolioLiquidezController.calcularLiquidezDisponible(corte.Id);
        resumen.montoTotal = (corte.Monto_Total__c == null ? 0 : corte.Monto_Total__c) + resumen.liquidezDisponible;

        List<Portafolio_EECC__c> detalles = [
            SELECT Monto_Total__c, TipoValor__c, TipoRenta__c, PlazoTotal__c, PlazoVencer__c, x_Rendimiento__c,
                   Valor_Efectivo__c, Emisor__r.Name, Sector__c
            FROM Portafolio_EECC__c
            WHERE Portafolio_Corte__c = :corte.Id
        ];

        resumen.rendimientoPonderado = calcularRendimientoPonderadoRentaFija(detalles);
        resumen.porTipo = agruparYSumar(detalles, TipoAgrupacion.TIPO_VALOR);
        resumen.porPlazo = agruparYSumar(detalles, TipoAgrupacion.PLAZO);
        resumen.porEmisor = agruparPorEmisor(detalles);
        resumen.porSector = agruparYSumar(detalles, TipoAgrupacion.SECTOR);
        return resumen;
    }

    private static Id obtenerCuentaDelUsuario() {
        List<User> usuarios = [SELECT AccountId FROM User WHERE Id = :UserInfo.getUserId() LIMIT 1];
        return usuarios.isEmpty() ? null : usuarios[0].AccountId;
    }

    private static Portafolio_Corte__c obtenerUltimoCorte(Id accountId) {
        List<Portafolio_Corte__c> cortes = [
            SELECT Id, Corte__c, Monto_Total__c
            FROM Portafolio_Corte__c
            WHERE Cuenta__c = :accountId
            ORDER BY Corte__c DESC
            LIMIT 1
        ];
        return cortes.isEmpty() ? null : cortes[0];
    }

    private static Decimal calcularRendimientoPonderadoRentaFija(List<Portafolio_EECC__c> detalles) {
        Decimal sumaPonderada = 0;
        Decimal sumaPesos = 0;
        for (Portafolio_EECC__c detalle : detalles) {
            if (detalle.TipoRenta__c != TIPO_RENTA_FIJA || detalle.x_Rendimiento__c == null
                || detalle.Valor_Efectivo__c == null || !cuentaParaTotales(detalle)) {
                continue;
            }
            sumaPonderada += detalle.x_Rendimiento__c * detalle.Valor_Efectivo__c;
            sumaPesos += detalle.Valor_Efectivo__c;
        }
        if (sumaPesos == 0) {
            return null;
        }
        return sumaPonderada / sumaPesos;
    }

    private enum TipoAgrupacion { TIPO_VALOR, PLAZO, SECTOR }

    private static List<Segmento> agruparYSumar(List<Portafolio_EECC__c> detalles, TipoAgrupacion tipo) {
        Map<String, Decimal> totalesPorEtiqueta = new Map<String, Decimal>();
        for (Portafolio_EECC__c detalle : detalles) {
            if (detalle.Monto_Total__c == null || !cuentaParaTotales(detalle)) {
                continue;
            }
            String etiqueta = etiquetaParaAgrupacion(detalle, tipo);
            if (String.isBlank(etiqueta)) {
                continue;
            }
            Decimal totalActual = totalesPorEtiqueta.containsKey(etiqueta) ? totalesPorEtiqueta.get(etiqueta) : 0;
            totalesPorEtiqueta.put(etiqueta, totalActual + detalle.Monto_Total__c);
        }

        List<String> etiquetasOrdenadas = new List<String>(totalesPorEtiqueta.keySet());
        etiquetasOrdenadas.sort();

        List<Segmento> resultado = new List<Segmento>();
        for (String etiqueta : etiquetasOrdenadas) {
            Segmento segmento = new Segmento();
            segmento.etiqueta = etiqueta;
            segmento.valor = totalesPorEtiqueta.get(etiqueta);
            resultado.add(segmento);
        }
        return resultado;
    }

    private static Boolean cuentaParaTotales(Portafolio_EECC__c detalle) {
        if (detalle.TipoRenta__c != TIPO_RENTA_FIJA) {
            return true;
        }
        return detalle.PlazoVencer__c != null && detalle.PlazoVencer__c >= 0;
    }

    private static String etiquetaParaAgrupacion(Portafolio_EECC__c detalle, TipoAgrupacion tipo) {
        if (tipo == TipoAgrupacion.TIPO_VALOR) {
            return detalle.TipoValor__c;
        }
        if (tipo == TipoAgrupacion.PLAZO) {
            return etiquetaPlazo(detalle);
        }
        return detalle.Sector__c;
    }

    private static List<Segmento> agruparPorEmisor(List<Portafolio_EECC__c> detalles) {
        Map<String, Decimal> totalesPorNombre = new Map<String, Decimal>();
        Map<String, String> siglasPorNombre = new Map<String, String>();
        for (Portafolio_EECC__c detalle : detalles) {
            if (detalle.Monto_Total__c == null || !cuentaParaTotales(detalle) || detalle.Emisor__r == null) {
                continue;
            }
            String nombre = detalle.Emisor__r.Name;
            if (String.isBlank(nombre)) {
                continue;
            }
            Decimal totalActual = totalesPorNombre.containsKey(nombre) ? totalesPorNombre.get(nombre) : 0;
            totalesPorNombre.put(nombre, totalActual + detalle.Monto_Total__c);
            if (!siglasPorNombre.containsKey(nombre)) {
                siglasPorNombre.put(nombre, siglasEmisor(nombre));
            }
        }

        List<String> nombresOrdenados = new List<String>(totalesPorNombre.keySet());
        nombresOrdenados.sort();

        List<Segmento> resultado = new List<Segmento>();
        for (String nombre : nombresOrdenados) {
            Segmento segmento = new Segmento();
            segmento.etiqueta = nombre + ' (' + siglasPorNombre.get(nombre) + ')';
            segmento.valor = totalesPorNombre.get(nombre);
            resultado.add(segmento);
        }
        return resultado;
    }

    private static final Set<String> PALABRAS_IGNORADAS_SIGLAS = new Set<String>{
        'S.A.', 'SA', 'C.A.', 'CA', 'CIA.', 'CIA', 'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y'
    };

    private static String siglasEmisor(String nombreEmisor) {
        if (String.isBlank(nombreEmisor)) {
            return null;
        }
        List<String> siglas = new List<String>();
        for (String palabra : nombreEmisor.split(' ')) {
            String palabraLimpia = palabra.trim();
            if (String.isBlank(palabraLimpia) || PALABRAS_IGNORADAS_SIGLAS.contains(palabraLimpia.toUpperCase())) {
                continue;
            }
            siglas.add(palabraLimpia.substring(0, 1).toUpperCase());
        }
        if (siglas.isEmpty()) {
            return nombreEmisor;
        }
        return String.join(siglas, '');
    }

    private static String etiquetaPlazo(Portafolio_EECC__c detalle) {
        if (detalle.TipoRenta__c == TIPO_RENTA_VARIABLE) {
            return TIPO_RENTA_VARIABLE;
        }
        if (detalle.TipoRenta__c == TIPO_RENTA_FIJA && detalle.PlazoTotal__c != null && detalle.PlazoTotal__c < PLAZO_CORTO_MAX_DIAS) {
            return 'Renta Fija Corto Plazo';
        }
        return 'Renta Fija Largo Plazo';
    }
}