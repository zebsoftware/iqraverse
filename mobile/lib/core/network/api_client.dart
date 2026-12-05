import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

/// Creates the shared REST client. Configure a real API base URL explicitly;
/// no production host or credentials are embedded in the application.
Dio createApiClient(String baseUrl) {
  final uri = Uri.tryParse(baseUrl);
  if (uri == null ||
      uri.host.isEmpty ||
      !['http', 'https'].contains(uri.scheme) ||
      uri.userInfo.isNotEmpty ||
      uri.hasQuery ||
      uri.hasFragment ||
      !uri.path.endsWith('/api/v1/')) {
    throw ArgumentError('Expected an API base URL ending in /api/v1/.');
  }
  final client = Dio(
    BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      sendTimeout: const Duration(seconds: 20),
      headers: {'Accept': 'application/json'},
    ),
  );
  if (!kReleaseMode && const bool.fromEnvironment('IQRA_PERF_TRACE')) {
    client.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) {
        options.extra['iqraTimer'] = Stopwatch()..start();
        handler.next(options);
      },
      onResponse: (response, handler) {
        _trace(response.requestOptions, response.statusCode);
        handler.next(response);
      },
      onError: (error, handler) {
        _trace(error.requestOptions, error.response?.statusCode);
        handler.next(error);
      },
    ));
  }
  return client;
}

void _trace(RequestOptions options, int? status) {
  final timer = options.extra.remove('iqraTimer');
  if (timer is Stopwatch) {
    final group = options.path.split('/').first;
    debugPrint('IQRA_PERF ${options.method} $group status=${status ?? 0} ms=${timer.elapsedMilliseconds}');
  }
}
