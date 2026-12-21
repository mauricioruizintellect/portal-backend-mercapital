// Candidato de solo lectura para revisión y despliegue autorizado en UAT.
@RestResource(urlMapping='/mercapital/v1/activacion/cuentas')
global with sharing class mc_ActivacionCuentasRest {
    private static final String FIELDS =
        'SELECT Id, Name, IsPersonAccount, RecordType.DeveloperName, PersonEmail, mc_email__c FROM Account';

    private class InvalidParameters extends Exception {}

    private static Id accountId(String value) {
        if (String.isBlank(value) || !Pattern.matches('^001[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$', value)) {
            throw new InvalidParameters();
        }
        try {
            return Id.valueOf(value);
        } catch (Exception ignored) {
            throw new InvalidParameters();
        }
    }

    @HttpGet
    global static void readAccounts() {
        try {
            Map<String,String> params = RestContext.request.params;
            for (String key : params.keySet()) {
                if (key != 'q' && key != 'after' && key != 'ids') {
                    throw new InvalidParameters();
                }
            }
            Map<String,Object> binds = new Map<String,Object>();
            String query;
            Boolean resolving = params.containsKey('ids');
            if (resolving) {
                if (params.containsKey('q') || params.containsKey('after')) {
                    throw new InvalidParameters();
                }
                String value = params.get('ids');
                if (String.isBlank(value) || value.length() > 949) {
                    throw new InvalidParameters();
                }
                List<String> rawIds = value.split(',');
                if (rawIds.size() > 50) throw new InvalidParameters();
                Set<Id> ids = new Set<Id>();
                for (String rawId : rawIds) ids.add(accountId(rawId));
                if (ids.isEmpty() || ids.size() != rawIds.size()) throw new InvalidParameters();
                binds.put('ids', ids);
                query = FIELDS + ' WHERE Id IN :ids ORDER BY Id LIMIT 50';
            } else {
                String term = params.containsKey('q') ? params.get('q').trim() : '';
                if (term.length() > 100) throw new InvalidParameters();
                List<String> conditions = new List<String>();
                if (String.isNotBlank(term)) {
                    binds.put('searchTerm', '%' + term + '%');
                    String filter = '(Name LIKE :searchTerm OR (IsPersonAccount = true AND PersonEmail LIKE :searchTerm)' +
                        ' OR (IsPersonAccount = false AND RecordType.DeveloperName = \'Business\' AND mc_email__c LIKE :searchTerm)';
                    if (Pattern.matches('^001[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$', term)) {
                        binds.put('exactId', accountId(term));
                        filter += ' OR Id = :exactId';
                    }
                    conditions.add(filter + ')');
                }
                if (params.containsKey('after')) {
                    binds.put('afterId', accountId(params.get('after')));
                    conditions.add('Id > :afterId');
                }
                query = FIELDS + (conditions.isEmpty() ? '' : ' WHERE ' + String.join(conditions, ' AND ')) +
                    ' ORDER BY Id LIMIT 51';
            }

            List<SObject> records = Database.queryWithBinds(query, binds, AccessLevel.USER_MODE);
            List<Map<String,Object>> accounts = new List<Map<String,Object>>();
            String nextAfter = null;
            for (Integer i = 0; i < records.size() && i < 50; i++) {
                Account a = (Account) records[i];
                String recordType = a.RecordType == null ? null : a.RecordType.DeveloperName;
                String email = a.IsPersonAccount ? a.PersonEmail :
                    (recordType == 'Business' ? a.mc_email__c : null);
                accounts.add(new Map<String,Object>{
                    'accountId' => String.valueOf(a.Id), 'name' => a.Name,
                    'isPersonAccount' => a.IsPersonAccount, 'recordType' => recordType,
                    'officialEmail' => email
                });
                if (i == 49 && !resolving && records.size() > 50) nextAfter = String.valueOf(a.Id);
            }
            respond(200, new Map<String,Object>{ 'accounts' => accounts, 'nextAfter' => nextAfter });
        } catch (InvalidParameters ignored) {
            respond(400, new Map<String,Object>{ 'code' => 'INVALID_REQUEST' });
        } catch (Exception ignored) {
            respond(503, new Map<String,Object>{ 'code' => 'SALESFORCE_UNAVAILABLE' });
        }
    }

    private static void respond(Integer status, Map<String,Object> body) {
        RestContext.response.statusCode = status;
        RestContext.response.addHeader('Content-Type', 'application/json');
        RestContext.response.addHeader('Cache-Control', 'no-store');
        RestContext.response.responseBody = Blob.valueOf(JSON.serialize(body));
    }
}
