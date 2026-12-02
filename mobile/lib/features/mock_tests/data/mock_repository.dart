import 'package:dio/dio.dart';

/// Requires an authenticated, session-bound Dio client. The server owns
/// deadlines, saved answers, violation counts, scoring and finalization.
class MockRepository {
  const MockRepository(this._client);

  final Dio _client;

  Future<List<Map<String, dynamic>>> blueprints(String variantId, String syllabusId) async {
    final response = await _client.get<List<dynamic>>('exams/variants/${Uri.encodeComponent(variantId)}/blueprints', queryParameters: {'syllabusVersionId': syllabusId});
    return (response.data ?? []).map((item) => Map<String, dynamic>.from(item as Map)).toList();
  }

  Future<Map<String, dynamic>?> recovery() async {
    final response = await _client.get<Map<String, dynamic>>('attempts/mock/recovery');
    final attempt = response.data?['attempt'];
    return attempt is Map ? Map<String, dynamic>.from(attempt) : null;
  }

  Future<Map<String, dynamic>> recover(String id, String password) async {
    final response = await _client.post<Map<String, dynamic>>(
      '${_path(id)}/recover',
      data: {'action': 'finalize_saved_answers', 'password': password},
    );
    final result = _body(response)['result'];
    if (result is! Map) throw const FormatException('Missing recovery result');
    return Map<String, dynamic>.from(result);
  }

  Future<Map<String, dynamic>> start(
    String blueprintId,
    String idempotencyKey,
  ) async {
    final response = await _client.post<Map<String, dynamic>>(
      'attempts/mock',
      data: {'blueprintId': blueprintId},
      options: Options(headers: {'Idempotency-Key': idempotencyKey}),
    );
    return _body(response);
  }

  Future<Map<String, dynamic>> resume(String attemptId) async {
    return _body(
      await _client.get<Map<String, dynamic>>(_path(attemptId)),
    );
  }

  Future<void> saveAnswer(
    String attemptId,
    String itemId,
    String optionId,
  ) async {
    await _client.put<dynamic>(
      '${_path(attemptId)}/answers/${Uri.encodeComponent(itemId)}',
      data: {'answer': optionId},
    );
  }

  Future<Map<String, dynamic>> reportScreenAway(
    String attemptId,
    String eventId,
  ) async {
    return _body(
      await _client.post<Map<String, dynamic>>(
        '${_path(attemptId)}/integrity-events',
        data: {'eventId': eventId, 'type': 'screen_away'},
      ),
    );
  }

  Future<void> submit(String attemptId) async {
    await _client.post<dynamic>('${_path(attemptId)}/submit');
  }

  Future<Map<String, dynamic>> result(String attemptId) async {
    return _body(
      await _client.get<Map<String, dynamic>>('${_path(attemptId)}/result'),
    );
  }

  String _path(String id) => 'attempts/${Uri.encodeComponent(id)}';

  Map<String, dynamic> _body(Response<Map<String, dynamic>> response) {
    return response.data ?? (throw const FormatException('Missing response.'));
  }
}
