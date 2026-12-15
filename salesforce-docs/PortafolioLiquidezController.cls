public without sharing class PortafolioLiquidezController {

    public class DetalleLiquidez {
        @AuraEnabled public Date fechaCorte;
        @AuraEnabled public List<MovimientoLiquidez> movimientos;
        @AuraEnabled public Decimal totalDebito;
        @AuraEnabled public Decimal totalCredito;
        @AuraEnabled public Decimal totalLiquidezDisponible;
    }

    public class MovimientoLiquidez {
        @AuraEnabled public Date fecha;
        @AuraEnabled public String descripcion;
        @AuraEnabled public Decimal saldoAnterior;
        @AuraEnabled public Decimal debito;
        @AuraEnabled public Decimal credito;
        @AuraEnabled public Decimal liquidezDisponible;
    }

    @AuraEnabled(cacheable=true)
    public static DetalleLiquidez getDetalleLiquidez(Id accountId) {
        DetalleLiquidez resultado = new DetalleLiquidez();
        resultado.movimientos = new List<MovimientoLiquidez>();
        resultado.totalDebito = 0;
        resultado.totalCredito = 0;
        resultado.totalLiquidezDisponible = 0;

        Id cuentaEfectiva = accountId != null ? accountId : obtenerCuentaDelUsuario();
        if (cuentaEfectiva == null) {
            return resultado;
        }

        Portafolio_Corte__c corte = obtenerUltimoCorte(cuentaEfectiva);
        if (corte == null) {
            return resultado;
        }
        resultado.fechaCorte = corte.Corte__c;

        List<Portafolio_Liquidez__c> registros = [
            SELECT Fecha__c, Descripcion__c, Saldo_Anterior__c, Debito__c, Credito__c
            FROM Portafolio_Liquidez__c
            WHERE Portafolio_Corte__c = :corte.Id
            ORDER BY Fecha__c ASC, CreatedDate ASC
        ];

        Decimal saldoInicial = saldoInicialDe(registros);
        for (Portafolio_Liquidez__c registro : registros) {
            Decimal saldoAnterior = registro.Saldo_Anterior__c == null ? 0 : registro.Saldo_Anterior__c;
            Decimal debito = registro.Debito__c == null ? 0 : registro.Debito__c;
            Decimal credito = registro.Credito__c == null ? 0 : registro.Credito__c;

            MovimientoLiquidez item = new MovimientoLiquidez();
            item.fecha = registro.Fecha__c;
            item.descripcion = registro.Descripcion__c;
            item.saldoAnterior = registro.Saldo_Anterior__c;
            item.debito = registro.Debito__c;
            item.credito = registro.Credito__c;
            item.liquidezDisponible = saldoAnterior + credito - debito;
            resultado.movimientos.add(item);

            resultado.totalDebito += debito;
            resultado.totalCredito += credito;
        }
        resultado.totalLiquidezDisponible = saldoInicial + resultado.totalCredito - resultado.totalDebito;
        return resultado;
    }

    // Liquidez disponible al cierre del corte: saldo anterior del primer movimiento + créditos - débitos.
    // Es el mismo valor que el saldo acumulado de la última fila del detalle.
    public static Decimal calcularLiquidezDisponible(Id corteId) {
        List<Portafolio_Liquidez__c> registros = [
            SELECT Saldo_Anterior__c, Debito__c, Credito__c
            FROM Portafolio_Liquidez__c
            WHERE Portafolio_Corte__c = :corteId
            ORDER BY Fecha__c ASC, CreatedDate ASC
        ];
        Decimal liquidez = saldoInicialDe(registros);
        for (Portafolio_Liquidez__c registro : registros) {
            liquidez += (registro.Credito__c == null ? 0 : registro.Credito__c)
                      - (registro.Debito__c == null ? 0 : registro.Debito__c);
        }
        return liquidez;
    }

    private static Decimal saldoInicialDe(List<Portafolio_Liquidez__c> registrosOrdenados) {
        if (registrosOrdenados.isEmpty() || registrosOrdenados[0].Saldo_Anterior__c == null) {
            return 0;
        }
        return registrosOrdenados[0].Saldo_Anterior__c;
    }

    private static Id obtenerCuentaDelUsuario() {
        List<User> usuarios = [SELECT AccountId FROM User WHERE Id = :UserInfo.getUserId() LIMIT 1];
        return usuarios.isEmpty() ? null : usuarios[0].AccountId;
    }

    private static Portafolio_Corte__c obtenerUltimoCorte(Id accountId) {
        List<Portafolio_Corte__c> cortes = [
            SELECT Id, Corte__c
            FROM Portafolio_Corte__c
            WHERE Cuenta__c = :accountId
            ORDER BY Corte__c DESC
            LIMIT 1
        ];
        return cortes.isEmpty() ? null : cortes[0];
    }
}