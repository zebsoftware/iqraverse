import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api_client.dart';

/// Opt-in loopback development only. Never enable this in a release build.
/// Android physical devices use adb reverse tcp:3001 tcp:3001.
class LocalBackendSession {
  LocalBackendSession()
    : client = createApiClient(production ? 'https://iqraverse-production-c4667bc0.up.railway.app/api/v1/' : staging ? 'https://radiant-harmony-staging.up.railway.app/api/v1/' : 'http://127.0.0.1:3001/api/v1/') {
    if (hosted) client.options.headers['X-IqraVerse-Client'] = 'native';
    client.options.followRedirects = false;
  }

  static const staging = kDebugMode && bool.fromEnvironment('IQRA_STAGING_BACKEND');
  static const production = bool.fromEnvironment('IQRA_PRODUCTION_BACKEND');
  static const hosted = production || staging;
  static const enabled = production || staging || (kDebugMode && bool.fromEnvironment('IQRA_LOCAL_BACKEND'));
  static const _key = production ? 'iqraverse.production.refresh' : staging ? 'iqraverse.staging.refresh' : 'iqraverse.local.refresh';
  final Dio client;
  final _storage = const FlutterSecureStorage();
  Map<String, dynamic>? user;
  DateTime? _expires;
  Future<void>? _refreshing;
  final CatalogMemoryCache _catalogCache = CatalogMemoryCache();

  Future<List<Map<String, dynamic>>> cachedCatalog(String key, Future<List<Map<String, dynamic>>> Function() load) async {
    await ensureAccess();
    final account = user?['id'];
    final scopedKey = '$account:$key';
    final cached = _catalogCache.read(scopedKey);
    if (cached != null) return cached;
    final diskKey = '$_key.catalog';
    if (key.startsWith('subjects:') && account != null) {
      try {
        final raw = await _storage.read(key: diskKey);
        final saved = raw == null ? null : jsonDecode(raw);
        if (saved is Map && saved['account'] == account && saved['key'] == key &&
            saved['savedAt'] is String && saved['rows'] is List) {
          final age = DateTime.now().difference(DateTime.parse(saved['savedAt'] as String));
          if (!age.isNegative && age < const Duration(minutes: 5) && user?['id'] == account) {
            final rows = (saved['rows'] as List).map((row) => Map<String,dynamic>.from(row as Map)).toList();
            _catalogCache.put(scopedKey, rows, savedAt: DateTime.parse(saved['savedAt'] as String));
            return rows;
          }
        }
      } catch (_) { /* Fall back to the network. */ }
    }
    final value = await load();
    if (user?['id'] == account && account != null) {
      _catalogCache.put(scopedKey, value);
      if (key.startsWith('subjects:')) {
        try {
          final encoded = jsonEncode({'account': account, 'key': key, 'savedAt': DateTime.now().toIso8601String(), 'rows': value});
          if (encoded.length <= 250000) {
            await _storage.write(key: diskKey, value: encoded);
          }
        } catch (_) { /* Memory cache still works. */ }
      }
    }
    return value;
  }


  void _check() {
    if (!enabled) throw StateError('Local backend mode is disabled.');
  }

  Options get _native => Options(
    contentType: Headers.jsonContentType,
    headers: {'X-IqraVerse-Client': 'native'},
  );

  Future<void> register(String email, String password, String name) async {
    _check();
    await client.post<dynamic>('auth/register', options: _native, data: {
      'email': email.trim(),
      'password': password,
      'displayName': name.trim(),
    });
  }

  Future<void> verifyEmail(String token, {String? email}) async {
    _check();
    await client.post<dynamic>('auth/verify-email', options: _native, data: production ? {'email': email?.trim(), 'code': token.trim()} : {'token': token.trim()});
  }

  Future<void> resendVerification(String email) async {
    _check();
    await client.post<dynamic>('auth/resend-verification', options: _native, data: {'email': email.trim()});
  }

  Future<void> requestPasswordReset(String email) async {
    _check();
    await client.post<dynamic>('auth/forgot-password', options: _native, data: {'email': email.trim()});
  }

  Future<void> resetPassword(String token, String password) async {
    _check();
    await client.post<dynamic>('auth/reset-password', options: _native, data: {'token': token.trim(), 'password': password});
  }

  Future<void> login(String email, String password) async {
    _check();
    final response = await client.post<Map<String, dynamic>>(
      'auth/login',
      options: _native,
      data: {'email': email.trim(), 'password': password},
    );
    await _accept(response.data);
  }

  Future<void> googleLogin(String idToken, {String? password}) async {
    _check();
    final response = await client.post<Map<String, dynamic>>(
      'auth/google', options: _native,
      data: {'idToken': idToken, if (password != null) 'password': password},
    );
    await _accept(response.data);
  }

  Future<String?> readExamPreference() async {
    final id = user?['id'];
    if (id == null) return null;
    try { return await _storage.read(key: '$_key.exam.$id'); }
    catch (_) { return null; }
  }

  Future<void> writeExamPreference(String exam) async {
    final id = user?['id'];
    if (id == null) return;
    try { await _storage.write(key: '$_key.exam.$id', value: exam); }
    catch (_) { /* Preference remains available in the current session. */ }
  }

  Future<void> _accept(Map<String, dynamic>? data) async {
    final access = data?['accessToken'];
    final refresh = data?['refreshToken'];
    final ttl = data?['expiresIn'];
    final account = data?['user'];
    if (access is! String || access.isEmpty ||
        refresh is! String || !RegExp(r'^[a-f0-9]{64}$').hasMatch(refresh) ||
        ttl is! int || ttl <= 0 || account is! Map<String, dynamic>) {
      throw const FormatException('Invalid session response.');
    }
    final roles = account['roles'];
    if (roles is! List || roles.length != 1 || roles.single != 'student') {
      throw StateError('Student account required.');
    }
    if (user?['id'] != account['id']) _catalogCache.clear();
    await _storage.write(key: _key, value: refresh);
    client.options.headers['Authorization'] = 'Bearer $access';
    user = account;
    _expires = DateTime.now().add(Duration(seconds: ttl));
  }

  Future<bool> restore() async {
    _check();
    final token = await _storage.read(key: _key);
    if (token == null) return false;
    await _rotate(storedToken: token);
    return true;
  }

  String get _mockKey => '$_key.mock.${user?['id']}';
  Future<String?> readMockState() => _storage.read(key: _mockKey);
  Future<void> writeMockState(String value) => _storage.write(key: _mockKey, value: value);
  Future<void> clearMockState() => _storage.delete(key: _mockKey);

  Future<void> ensureAccess() async {
    _check();
    if (user == null) throw StateError('Sign in first.');
    if (_expires?.isAfter(DateTime.now().add(const Duration(seconds: 30))) ?? false) return;
    final pending = _refreshing;
    if (pending != null) return pending;
    final operation = _rotate();
    _refreshing = operation;
    try {
      await operation;
    } finally {
      _refreshing = null;
    }
  }

  Future<void> _rotate({String? storedToken}) async {
    try {
      final token = storedToken ?? await _storage.read(key: _key);
      if (token == null) throw StateError('Sign in again.');
      final response = await client.post<Map<String, dynamic>>(
        'auth/refresh', options: _native, data: {'refreshToken': token},
      );
      await _accept(response.data);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 400 || status == 401 || status == 403) await clear();
      rethrow;
    } catch (_) {
      await clear();
      rethrow;
    }
  }

  Future<void> logout() async {
    try {
      await ensureAccess();
      final token = await _storage.read(key: _key);
      await client.post<dynamic>('auth/logout', options: _native,
        data: {'refreshToken': token});
    } finally {
      await clear();
    }
  }

  Future<void> clear() async {
    _catalogCache.clear();
    user = null;
    _expires = null;
    client.options.headers.remove('Authorization');
    await _storage.delete(key: _key);
    await _storage.delete(key: '$_key.catalog');
  }

  static String safeError(Object error) {
    if (error is DioException) {
      if (error.response == null) {
        if (hosted) return 'Cannot connect. Check your internet connection and try again.';
        return 'Cannot reach the local backend. Start the server on port 3001, connect your Android device by USB, and run adb reverse tcp:3001 tcp:3001.';
      }
      final body = error.response?.data;
      final code = body is Map ? body['code'] : null;
      if (hosted && error.response?.statusCode == 403) return 'This service is not available yet. Please try again later.';
      return switch (code) {
        'INVALID_TOKEN' => 'Invalid or expired code. Request a new email and try again.',
        'EMAIL_NOT_VERIFIED' => 'Verify your email before signing in.',
        'INVALID_CREDENTIALS' => 'Invalid email or password.',
        'ACCOUNT_CONFLICT' || 'EMAIL_ALREADY_EXISTS' || 'CONFLICT' => 'An account may already exist. Try signing in or resending verification.',
        'VALIDATION_ERROR' => 'Check your email, display name and password (at least 8 characters).',
        'RATE_LIMITED' => 'Too many requests. Try again later.',
        'INTERNAL_ERROR' => 'Something went wrong. Please try again later.',
        'TRANSPORT_DENIED' => 'The server rejected this authentication transport.',
        'SERVICE_UNAVAILABLE' => 'Service temporarily unavailable. If registering, try resending verification before trying again.',
        'INSUFFICIENT_QUESTION_BANK' => 'Not enough eligible questions for these filters. Try more topics or fewer questions.',
        'ACTIVE_SECURE_MOCK' => 'Finish the active secure mock first.',
        'UNAUTHENTICATED' || 'INVALID_SESSION' => 'Session expired. Sign in again.',
        _ => 'Request failed. Check the connected backend and try again.',
      };
    }
    return 'Unable to complete the request. Check the session and server.';
  }
}

/// Bounded, account-scoped metadata only. A clock can be injected in tests.
class CatalogMemoryCache {
  CatalogMemoryCache({DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final DateTime Function() _clock;
  final _entries = <String, (DateTime, List<Map<String, dynamic>>)>{};
  List<Map<String, dynamic>>? read(String key) {
    final entry = _entries.remove(key);
    if (entry == null) return null;
    final age = _clock().difference(entry.$1);
    if (age.isNegative || age >= const Duration(minutes: 5)) return null;
    _entries[key] = entry;
    return entry.$2;
  }
  void put(String key, List<Map<String, dynamic>> rows, {DateTime? savedAt}) {
    _entries.remove(key);
    if (_entries.length >= 8) _entries.remove(_entries.keys.first);
    _entries[key] = (savedAt ?? _clock(), rows);
  }
  void clear() => _entries.clear();
}
