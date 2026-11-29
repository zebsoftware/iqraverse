import 'package:dio/dio.dart';

import 'dart:math';

import '../../../core/network/local_backend_session.dart';

class LivePracticeRepository {
  const LivePracticeRepository(this.session);
  final LocalBackendSession session;

  static String newKey() {
    final random = Random.secure();
    return List.generate(32, (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  }

  Future<Map<String, dynamic>> create({
    required String variantId,
    required List<String> topicIds,
    required String difficulty,
    required int count,
    required String key,
  }) async {
    await session.ensureAccess();
    final response = await session.client.post<Map<String, dynamic>>(
      'attempts/custom',
      data: {'variantId': variantId, 'topicIds': topicIds, 'difficulty': difficulty,
        'count': count, 'formats': ['single_select']},
      options: Options(headers: {'Idempotency-Key': key}),
    );
    return response.data ?? (throw const FormatException('Missing attempt'));
  }

  Future<void> save(String attemptId, String itemId, String optionId) async {
    await session.ensureAccess();
    await session.client.put<dynamic>(
      'attempts/${Uri.encodeComponent(attemptId)}/answers/${Uri.encodeComponent(itemId)}',
      data: {'answer': optionId},
    );
  }

  Future<Map<String, dynamic>> submit(String attemptId) async {
    await session.ensureAccess();
    final response = await session.client.post<Map<String, dynamic>>(
      'attempts/${Uri.encodeComponent(attemptId)}/submit',
    );
    return response.data ?? (throw const FormatException('Missing result'));
  }

  Future<Map<String, dynamic>> progress(String variantId, String syllabusId) async {
    await session.ensureAccess();
    final response = await session.client.get<Map<String, dynamic>>(
      'progress/${Uri.encodeComponent(variantId)}',
      queryParameters: {'syllabusVersionId': syllabusId, 'mode': 'practice'},
    );
    return response.data ?? (throw const FormatException('Missing progress'));
  }

  Future<Map<String, dynamic>> history(String variantId, String syllabusId, {String? cursor}) async {
    await session.ensureAccess();
    final response = await session.client.get<Map<String, dynamic>>(
      'attempts',
      queryParameters: {'variantId': variantId, 'syllabusVersionId': syllabusId,
        'mode': 'practice', 'cursor': ?cursor, 'limit': 20},
    );
    return response.data ?? (throw const FormatException('Missing history'));
  }
}
