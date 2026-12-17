import 'client.dart';
import 'types.dart';

class StorXQueryBuilder {
  final StorXClient _client;
  final String _table;

  String _action = 'select';
  List<String>? _columns;
  final List<Map<String, dynamic>> _where = [];
  final List<Map<String, String>> _orderBy = [];
  int? _limit;
  int? _offset;
  dynamic _records;
  Map<String, dynamic>? _values;
  String? _idempotencyKey;
  bool _single = false;
  bool _maybeSingle = false;

  StorXQueryBuilder(this._client, this._table);

  StorXQueryBuilder select([String columns = '*']) {
    _action = 'select';
    final trimmed = columns.trim();
    if (trimmed.isEmpty || trimmed == '*') {
      _columns = null;
    } else {
      _columns = trimmed
          .split(',')
          .map((e) => e.trim())
          .where((e) => e.isNotEmpty)
          .toList();
    }
    return this;
  }

  StorXQueryBuilder insert(dynamic records) {
    _action = 'insert';
    _records = records;
    return this;
  }

  StorXQueryBuilder update(Map<String, dynamic> values) {
    _action = 'update';
    _values = values;
    return this;
  }

  StorXQueryBuilder delete() {
    _action = 'delete';
    return this;
  }

  StorXQueryBuilder eq(String column, dynamic value) =>
      _addFilter(column, 'eq', value);

  StorXQueryBuilder neq(String column, dynamic value) =>
      _addFilter(column, 'neq', value);

  StorXQueryBuilder gt(String column, dynamic value) =>
      _addFilter(column, 'gt', value);

  StorXQueryBuilder gte(String column, dynamic value) =>
      _addFilter(column, 'gte', value);

  StorXQueryBuilder lt(String column, dynamic value) =>
      _addFilter(column, 'lt', value);

  StorXQueryBuilder lte(String column, dynamic value) =>
      _addFilter(column, 'lte', value);

  StorXQueryBuilder like(String column, String pattern) =>
      _addFilter(column, 'like', pattern);

  StorXQueryBuilder ilike(String column, String pattern) =>
      _addFilter(column, 'ilike', pattern);

  StorXQueryBuilder inFilter(String column, List<dynamic> values) =>
      _addFilter(column, 'in', values);

  StorXQueryBuilder isNull(String column) =>
      _addFilter(column, 'is_null');

  StorXQueryBuilder isNotNull(String column) =>
      _addFilter(column, 'is_not_null');

  StorXQueryBuilder order(String column, {bool ascending = true}) {
    _orderBy.add({
      'column': column,
      'direction': ascending ? 'asc' : 'desc',
    });
    return this;
  }

  StorXQueryBuilder limit(int count) {
    _limit = count;
    return this;
  }

  StorXQueryBuilder offset(int count) {
    _offset = count;
    return this;
  }

  StorXQueryBuilder range(int from, int to) {
    final safeFrom = from < 0 ? 0 : from;
    final safeTo = to < safeFrom ? safeFrom : to;
    _offset = safeFrom;
    _limit = safeTo - safeFrom + 1;
    return this;
  }

  StorXQueryBuilder single() {
    _single = true;
    _maybeSingle = false;
    return this;
  }

  StorXQueryBuilder maybeSingle() {
    _maybeSingle = true;
    _single = false;
    return this;
  }

  StorXQueryBuilder idempotencyKey(String key) {
    _idempotencyKey = key;
    return this;
  }

  Future<StorXResponse<dynamic>> execute() async {
    final body = <String, dynamic>{
      'table': _table,
      'action': _action,
      if (_columns != null && _columns!.isNotEmpty) 'columns': _columns,
      if (_where.isNotEmpty) 'where': _where,
      if (_orderBy.isNotEmpty) 'orderBy': _orderBy,
      if (_limit != null) 'limit': _limit,
      if (_offset != null) 'offset': _offset,
      if (_action == 'insert' && _records != null) 'records': _records,
      if (_action == 'update' && _values != null) 'values': _values,
      if (_idempotencyKey != null) 'idempotencyKey': _idempotencyKey,
    };

    final res = await _client.requestJson<dynamic>(
      '/api/v1/sdk/database/query',
      method: 'POST',
      body: body,
    );

    if (res.hasError) {
      return res;
    }

    List<dynamic> rows;
    int? total;
    if (res.data is List) {
      rows = res.data as List<dynamic>;
      total = rows.length;
    } else if (res.data is Map && (res.data as Map)['records'] is List) {
      final map = res.data as Map;
      rows = map['records'] as List<dynamic>;
      total = (map['total'] as num?)?.toInt();
    } else {
      rows = const [];
      total = 0;
    }

    if (_single) {
      if (rows.isEmpty) {
        return const StorXResponse(
          error: StorXError(
            message: 'Record not found',
            code: 'RECORD_NOT_FOUND',
            status: 404,
          ),
        );
      }
      if (rows.length > 1) {
        return StorXResponse(
          error: StorXError(
            message: 'Expected single row, got ${rows.length}',
            code: 'MULTIPLE_ROWS',
            status: 406,
          ),
        );
      }
      return StorXResponse(data: rows.first, count: total);
    }

    if (_maybeSingle) {
      if (rows.length > 1) {
        return StorXResponse(
          error: StorXError(
            message: 'Expected at most one row, got ${rows.length}',
            code: 'MULTIPLE_ROWS',
            status: 406,
          ),
        );
      }
      return StorXResponse(
        data: rows.isEmpty ? null : rows.first,
        count: total,
      );
    }

    return StorXResponse(data: rows, count: total);
  }

  StorXQueryBuilder _addFilter(String column, String op, [dynamic value]) {
    _where.add({
      'column': column,
      'op': op,
      if (value != null) 'value': value,
    });
    return this;
  }
}
