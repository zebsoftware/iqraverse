import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/widgets/study_panel.dart';
import '../../profile/presentation/student_settings.dart';

import 'package:dio/dio.dart';

import '../../exams/domain/exam.dart';
import '../../practice/presentation/practice_screen.dart';
import '../../mock_tests/presentation/mock_preview_screen.dart';
import '../../courses/presentation/study_screen.dart';
import '../../analytics/presentation/analytics_screen.dart';

import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../curriculum/data/catalog_repository.dart';
import '../../practice/presentation/live_practice_screen.dart';
import '../../mock_tests/presentation/live_mock_screen.dart';
import 'auth_screen.dart';
import '../../courses/presentation/topic_learning_screen.dart';
import '../../courses/presentation/live_courses_screen.dart';
import '../../practice/data/live_practice_repository.dart';

class LocalBackendScreen extends ConsumerStatefulWidget {
  const LocalBackendScreen({super.key, this.register = false});
  final bool register;

  @override
  ConsumerState<LocalBackendScreen> createState() => _LocalBackendScreenState();
}

class _LocalBackendScreenState extends ConsumerState<LocalBackendScreen> {
  final session = LocalBackendSession();
  static const _google = MethodChannel('iqraverse/google_auth');
  static const _googleClientId = String.fromEnvironment('IQRA_GOOGLE_CLIENT_ID');
  bool _needsExamSelection = false;
  bool get _googleConfigured => LocalBackendSession.production && !kIsWeb &&
      defaultTargetPlatform == TargetPlatform.android &&
      RegExp(r'^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$').hasMatch(_googleClientId);

  Future<void> _googleLogin() => _run(() async {
    try {
      final token = await _google.invokeMethod<String>('signIn', _googleClientId);
      if (!mounted) return;
      if (token == null || token.isEmpty) {
        setState(() => _message = 'Google did not return an ID token. Check Android OAuth registration and retry.');
        return;
      }
      try {
        await session.googleLogin(token);
      } on DioException catch (error) {
        final body = error.response?.data;
        if (error.response?.statusCode != 409 || body is! Map || body['code'] != 'ACCOUNT_CONFLICT') rethrow;
        if (!mounted) return;
        final controller = TextEditingController();
        String? password;
        try {
          password = await showDialog<String>(context: context, builder: (context) => AlertDialog(
            title: const Text('Link your existing account'),
            content: TextField(controller: controller, obscureText: true, autocorrect: false,
              enableSuggestions: false, decoration: const InputDecoration(labelText: 'Existing IqraVerse password')),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(context, controller.text), child: const Text('Link account')),
            ],
          ));
        } finally { controller.dispose(); }
        if (!mounted || password == null || password.isEmpty) return;
        await session.googleLogin(token, password: password);
      }
      if (!mounted) return;
      _password.clear();
      setState(() {});
      await _load(useSessionUser: true);
    } on PlatformException catch (error) {
      if (!mounted) return;
      final detail = error.details;
      final type = detail is String && RegExp(r'^[A-Za-z0-9_]{1,80}$').hasMatch(detail) ? ' ($detail)' : '';
      setState(() => _message = error.code == 'GOOGLE_CANCELLED'
          ? 'Google sign-in ended without a credential. If you selected an account, check the Android OAuth package and SHA-1 certificate.'
          : 'Google credential request failed$type. Check Google Play services and Android OAuth configuration.');
    } on DioException catch (error) {
      if (!mounted) return;
      final status = error.response?.statusCode;
      final body = error.response?.data;
      final rawCode = body is Map ? body['code'] : null;
      final code = rawCode is String && RegExp(r'^[A-Z_]{1,60}$').hasMatch(rawCode) ? rawCode : 'REQUEST_FAILED';
      setState(() => _message = status == null
          ? 'Google credential received, but the server could not be reached.'
          : 'Google credential received; server rejected the request ($status / $code).');
    }
  });
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _token = TextEditingController();
  bool _restoringSession = LocalBackendSession.production;
  bool _restoreFailed = false;
  bool _busy = false;
  bool _verifying = false;
  bool _hidePassword = true;
  bool _recovering = false;
  Map<String, dynamic> _capabilities = {};
  DateTime? _resendAt;
  bool _available(String key) =>
      !LocalBackendSession.production || _capabilities[key] == true;
  late bool _register = widget.register;
  int _tab = 0;
  final Set<int> _visitedTabs = {0};
  int _practiceRequest = 0;
  Exam _activeExam = Exam.nsct;
  bool get _preview => _activeExam != Exam.nsct;
  DateTime? _lastBack;
  static const _progressLifetime = Duration(minutes: 2);
  List<Map> _weakTopics = const [];
  List<String> _practiceTopics = const [];
  DateTime? _progressLoadedAt;
  bool _progressLoading = false;
  bool _progressFailed = false;
  int _progressVersion = 0;
  String? _lastTopicId;
  String? _lastTopicTitle;

  void _resetProgress() {
    _progressVersion++;
    _progressLoading = false;
    _progressFailed = false;
    _progressLoadedAt = null;
    _weakTopics = const [];
  }

  Future<void> _refreshProgress() async {
    final variant = _selected;
    final loadedAt = _progressLoadedAt;
    if (variant == null ||
        _preview ||
        !_available('practice') ||
        _progressLoading ||
        (loadedAt != null &&
            DateTime.now().difference(loadedAt) < _progressLifetime)) {
      return;
    }
    final version = _progressVersion;
    setState(() {
      _progressLoading = true;
      _progressFailed = false;
    });
    try {
      final data = await LivePracticeRepository(session).progress(
        variant['id'] as String,
        variant['activeSyllabusId'] as String,
      );
      if (!mounted || version != _progressVersion) return;
      final topics =
          (data['topics'] as List? ?? [])
              .whereType<Map>()
              .where(
                (row) =>
                    row['status'] == 'weak' &&
                    row['accuracy'] is num &&
                    row['topicId'] is String,
              )
              .toList()
            ..sort(
              (a, b) => (a['accuracy'] as num).compareTo(b['accuracy'] as num),
            );
      setState(() {
        _weakTopics = topics.take(3).toList();
        _progressLoadedAt = DateTime.now();
      });
    } catch (_) {
      if (mounted && version == _progressVersion) {
        setState(() => _progressFailed = true);
      }
    } finally {
      if (mounted && version == _progressVersion) {
        setState(() => _progressLoading = false);
      }
    }
  }

  void _invalidateProgress() {
    _progressVersion++;
    _progressLoading = false;
    _progressLoadedAt = null;
  }

  void _openPractice(Iterable<String> topics) {
    final validTopics = {
      for (final subject in _subjects)
        for (final topic in (subject['topics'] as List? ?? []).whereType<Map>())
          if (topic['id'] is String) topic['id'] as String,
    };
    final selected = topics.where(validTopics.contains).toList();
    setState(() {
      _practiceTopics = selected;
      _practiceRequest++;
      _visitedTabs.add(2);
      _tab = 2;
      _lastBack = null;
    });
  }

  void _openTab(int index) {
    if (index == _tab) return;
    setState(() {
      _tab = index;
      _visitedTabs.add(index);
      _lastBack = null;
    });
    if (index == 0) _refreshProgress();
  }

  void _back() {
    if (_tab != 0) {
      _openTab(0);
      return;
    }
    final now = DateTime.now();
    if (_lastBack != null &&
        now.difference(_lastBack!) < const Duration(seconds: 2)) {
      SystemNavigator.pop();
      return;
    }
    _lastBack = now;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Press back again to exit')));
  }

  Future<void> _openLessons(String topicId, String title) async {
    if (!mounted) return;
    setState(() {
      _lastTopicId = topicId;
      _lastTopicTitle = title;
    });
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => TopicLearningScreen(
          session: session,
          topicId: topicId,
          title: title,
        ),
      ),
    );
  }

  void _study() {
    if (_preview) {
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => Scaffold(
            appBar: AppBar(title: Text('${_activeExam.label} · Preview')),
            body: StudyScreen(exam: _activeExam),
          ),
        ),
      );
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Study syllabus')),
          body: SafeArea(
            child: ListView(
              padding: const EdgeInsets.all(20),
              children: [
                for (final subject in _subjects)
                  Card(
                    child: ExpansionTile(
                      title: Text('${subject['name']}'),
                      children: [
                        for (final topic in (subject['topics'] as List? ?? []))
                          ListTile(
                            title: Text('${topic['name']}'),
                            subtitle: Text('${topic['chapterName']}'),
                            trailing: const Icon(Icons.chevron_right),
                            onTap:
                                LocalBackendSession.production &&
                                    _available('learning') &&
                                    topic['id'] is String
                                ? () => _openLessons(
                                    topic['id'] as String,
                                    '${topic['name']}',
                                  )
                                : null,
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Map<String, dynamic>? _selected;
  List<Map<String, dynamic>> _subjects = [];
  bool _catalogLoaded = false;
  String? _message;
  List<Map<String, dynamic>> _variants = [];

  Future<void> _run(Future<void> Function() action) async {
    if (_busy || !mounted) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await action();
    } catch (error) {
      if (mounted) {
        setState(() => _message = LocalBackendSession.safeError(error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void initState() {
    super.initState();
    if (LocalBackendSession.production) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted) return;
        await _restoreSession();
      });
    }
  }

  Future<void> _restoreSession() async {
    if (!mounted || _busy) return;
    setState(() { _restoringSession = true; _restoreFailed = false; });
    try {
      if (await session.restore()) {
        if (!mounted) return;
        setState(() => _restoringSession = false);
        await _run(() => _load(useSessionUser: true));
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _restoreFailed = true;
          _message = LocalBackendSession.safeError(error);
        });
      }
    } finally {
      if (mounted) setState(() => _restoringSession = false);
    }
  }

  Future<void> _progress() async {
    if (_preview) {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => AnalyticsScreen(exam: _activeExam),
        ),
      );
      return;
    }
    final v = _selected;
    if (v == null) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _CourseProgressScreen(
          session: session,
          variant: v,
          subjects: _subjects,
        ),
      ),
    );
  }

  Future<void> _health() async {
    final response = await session.client.get<Map<String, dynamic>>('health');
    if (response.data?['status'] != 'ok') {
      throw const FormatException('Unexpected health response.');
    }
    if (mounted) setState(() => _message = 'Backend reachable · health OK');
  }

  Future<void> _load({bool useSessionUser = false}) async {
    await session.ensureAccess();
    final accountFromSession = useSessionUser ? session.user : null;
    final responses = await Future.wait([
      if (accountFromSession == null)
        session.client.get<Map<String, dynamic>>('me'),
      if (LocalBackendSession.production)
        session.client.get<Map<String, dynamic>>('capabilities'),
    ]);
    final account = accountFromSession ?? responses.first.data;
    final caps = LocalBackendSession.production
        ? responses.last.data ?? <String, dynamic>{}
        : <String, dynamic>{};
    final variants =
        LocalBackendSession.staging ||
            (LocalBackendSession.production && caps['catalog'] != true)
        ? <Map<String, dynamic>>[]
        : await session.cachedCatalog('variants', CatalogRepository(session.client).variants);
    if (!mounted) return;
    setState(() {
      session.user = account ?? session.user;
      _capabilities = caps;
      _variants = variants;
      _selected = null;
      _subjects = [];
      _catalogLoaded = false;
      _visitedTabs..clear()..add(_tab);
      _resetProgress();
      _lastTopicId = null;
      _lastTopicTitle = null;
    });
    if (LocalBackendSession.production && variants.length == 1) {
      final preference = await session.readExamPreference();
      if (!mounted) return;
      if (preference == null || !Exam.values.any((exam) => exam.name == preference)) {
        setState(() => _needsExamSelection = true);
      } else {
        _activeExam = Exam.values.firstWhere((exam) => exam.name == preference);
        await _choose(variants.single);
      }
    }
  }

  Future<void> _choose(Map<String, dynamic> variant) async {
    if (!mounted) return;
    setState(() {
      _selected = variant;
      _visitedTabs..clear()..add(0);
      _subjects = [];
      _catalogLoaded = false;
      _tab = 0;
      _lastBack = null;
      _practiceTopics = const [];
      _resetProgress();
    });
    await session.ensureAccess();
    final subjects = await session.cachedCatalog(
      'subjects:${variant['id']}:${variant['activeSyllabusId']}',
      () => CatalogRepository(session.client).subjects(
        variant['id'] as String,
        syllabusVersionId: variant['activeSyllabusId'] as String,
      ),
    );
    if (!mounted) return;
    setState(() {
      _subjects = subjects;
      _catalogLoaded = true;
    });
    _refreshProgress();
  }

  Widget _firstExamSelection(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Choose your examination'), automaticallyImplyLeading: false),
    body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
      Text('Choose your exam', style: Theme.of(context).textTheme.headlineMedium),
      const SizedBox(height: 8),
      const Text('Switch workspaces anytime from Profile.'),
      const SizedBox(height: 20),
      for (final exam in Exam.values) Card(
        color: exam == Exam.nsct ? const Color(0xFF123F31) : null,
        child: ListTile(
        textColor: exam == Exam.nsct ? Colors.white : null,
        iconColor: exam == Exam.nsct ? const Color(0xFFD1F879) : null,
        leading: Icon(switch (exam) {
          Exam.nsct => Icons.code, Exam.mdcat => Icons.medical_services_outlined,
          Exam.nat => Icons.calculate_outlined, Exam.ielts => Icons.language,
        }),
        title: Text(exam.label),
        subtitle: Text(exam == Exam.nsct ? 'Live learning and examinations' : '${exam.description} · Sample preview'),
        trailing: const Icon(Icons.chevron_right),
        onTap: _busy ? null : () => _run(() async {
          _activeExam = exam;
          await session.writeExamPreference(exam.name);
          if (!mounted) return;
          setState(() => _needsExamSelection = false);
          await _choose(_variants.single);
        }),
      )),
      TextButton(onPressed: _busy ? null : _signOut, child: const Text('Sign out')),
    ])),
  );

  Future<void> _switchExam() async {
    final next = await showModalBottomSheet<Exam>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(
                'Switch examination',
                style: Theme.of(context).textTheme.titleLarge,
              ),
            ),
            for (final exam in Exam.values)
              ListTile(
                title: Text(exam.label),
                subtitle: exam == Exam.nsct
                    ? null
                    : const Text('Sample preview'),
                selected: exam == _activeExam,
                trailing: exam == _activeExam ? const Icon(Icons.check) : null,
                onTap: () => Navigator.pop(context, exam),
              ),
          ],
        ),
      ),
    );
    if (!mounted || next == null || next == _activeExam) return;
    setState(() {
      _activeExam = next;
      _visitedTabs..clear()..add(_tab);
      _practiceTopics = const [];
    });
    await session.writeExamPreference(next.name);
    if (!_preview) _refreshProgress();
  }

  Future<void> _signOut() => _run(() async {
    try {
      await session.logout();
    } finally {
      _variants = [];
      _selected = null;
      _subjects = [];
      _capabilities = {};
      _catalogLoaded = false;
      _activeExam = Exam.nsct;
      _needsExamSelection = false;
      _visitedTabs..clear()..add(0);
      _tab = 0;
      _resetProgress();
      _lastTopicId = null;
      _lastTopicTitle = null;
      _practiceTopics = const [];
    }
  });

  Widget _settings() => StudentSettings(
    name: '${session.user?['displayName'] ?? 'Student'}',
    email: '${session.user?['email'] ?? ''}',
    exam: _selected == null ? null : _activeExam.label,
    onSwitchExam: _busy || _selected == null ? null : _switchExam,
    onEditProfile: _busy || !LocalBackendSession.production
        ? null
        : _editProfile,
    onRequestReset: _busy || !LocalBackendSession.production
        ? null
        : () => _run(() async {
            final email = session.user?['email'];
            if (email is! String || email.isEmpty) return;
            await session.requestPasswordReset(email);
            if (mounted) {
              setState(
                () => _message = 'If eligible, a reset email will be sent.',
              );
            }
          }),
    onSignOut: _busy ? null : _signOut,
  );

  Map<String, String> get _topicNames => <String, String>{
    for (final subject in _subjects)
      for (final topic in (subject['topics'] as List? ?? []).whereType<Map>())
        if (topic['id'] is String) topic['id'] as String: '${topic['name']}',
  };

  Widget _home(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final name = '${session.user?['displayName'] ?? 'Student'}';
    final canStudy = !_busy && (_preview || _catalogLoaded);
    final canPractice =
        !_busy && (_preview || (_catalogLoaded && _available('practice')));
    final canResume =
        !_preview &&
        _lastTopicId != null &&
        _lastTopicTitle != null &&
        _available('learning');
    final topics = _topicNames;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 12,
          runSpacing: 8,
          children: [
            Text('IqraVerse', style: theme.textTheme.titleLarge),
            Chip(
              shape: const StadiumBorder(),
              side: BorderSide(color: colors.outline),
              avatar: Icon(
                Icons.assignment_outlined,
                size: 17,
                color: colors.secondary,
              ),
              label: Text(_activeExam.label),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text('Ready to learn?', style: theme.textTheme.headlineMedium),
        const SizedBox(height: 4),
        Text('Hi, $name · ${_activeExam.label}', style: TextStyle(color: colors.onSurfaceVariant)),
        if (_preview) ...[
          const SizedBox(height: 8),
          Text(
            'Sample preview',
            style: TextStyle(color: colors.onSurfaceVariant),
          ),
        ],
        const SizedBox(height: 20),
        StudyHero(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('STUDY SYLLABUS', style: TextStyle(color: Color(0xFFD1F879), fontSize: 11, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              Text('Explore topics', style: theme.textTheme.titleLarge?.copyWith(color: Colors.white)),
              const SizedBox(height: 4),
              Text(
                canResume
                    ? _lastTopicTitle!
                    : _preview
                    ? 'Browse sample topics'
                    : 'Explore your syllabus',
                style: const TextStyle(color: Color(0xFFD3E8DA)),
              ),
              const SizedBox(height: 12),
              if (!_preview && !_catalogLoaded)
                _busy
                    ? const Text('Loading syllabus…')
                    : OutlinedButton(
                        onPressed: () => _run(() => _choose(_selected!)),
                        child: const Text('Retry syllabus'),
                      )
              else
                FilledButton(
                  onPressed: !canStudy
                      ? null
                      : canResume
                      ? () => _openLessons(_lastTopicId!, _lastTopicTitle!)
                      : _study,
                  child: Text(canResume ? 'Resume lesson' : 'Start learning'),
                ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(child: ListTile(
          title: const Text('Build my quiz', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('Pick topics, difficulty and question count'),
          trailing: const Icon(Icons.chevron_right),
          onTap: canPractice ? () => _openTab(2) : null,
        )),
        Card(child: ListTile(
          title: const Text('Mock examination', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('Fixed pattern · Secure mode'),
          trailing: const Icon(Icons.chevron_right),
          onTap: !_busy ? () => _openTab(1) : null,
        )),
        Card(child: ListTile(
          title: const Text('My progress', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('Topic accuracy and practice history'),
          trailing: const Icon(Icons.chevron_right),
          onTap: canPractice ? _progress : null,
        )),
        const SizedBox(height: 22),
        if (_preview || _available('practice'))
          StudyPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.track_changes_outlined, color: colors.primary),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Needs attention',
                        style: theme.textTheme.titleLarge,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (_preview)
                  const Text('See your sample practice progress.')
                else if (_weakTopics.isNotEmpty)
                  for (final row in _weakTopics)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${topics[row['topicId']] ?? row['topicName'] ?? 'Syllabus topic'}',
                      ),
                      subtitle: const Text('Practice accuracy'),
                      trailing: Text(
                        '${row['accuracy']}%',
                        style: TextStyle(
                          color: colors.error,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      onTap: canPractice && topics.containsKey(row['topicId'])
                          ? () => _openPractice([row['topicId'] as String])
                          : null,
                    )
                else if (_progressFailed)
                  TextButton(
                    onPressed: _refreshProgress,
                    child: const Text('Retry progress'),
                  )
                else if (_progressLoading)
                  const Text('Checking your latest practice…')
                else
                  Text(
                    _progressLoadedAt == null
                        ? 'Complete a quiz to see which topics need more practice.'
                        : 'No topics marked weak in your latest practice.',
                  ),
                if (canPractice)
                  TextButton(
                    onPressed: _progress,
                    child: const Text('View progress'),
                  ),
              ],
            ),
          ),
        const SizedBox(height: 20),
        Text('Your study workspace', style: theme.textTheme.titleLarge),
        const SizedBox(height: 10),
        StudyPanel(child: Column(children: [
          if (!_preview && _catalogLoaded)
            Row(children: [
              Expanded(child: ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.layers_outlined, color: colors.secondary), title: Text('${_subjects.length}'), subtitle: const Text('Subjects'))),
              Expanded(child: ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.menu_book_outlined, color: colors.primary), title: Text('${topics.length}'), subtitle: const Text('Topics'))),
            ]),
          ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.auto_stories_outlined, color: colors.primary),
            title: const Text('Learning resources'), subtitle: const Text('Explore published study material'),
            trailing: const Icon(Icons.chevron_right), onTap: canStudy ? _study : null),
          const Divider(),
          ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.insights_outlined, color: colors.secondary),
            title: const Text('Your progress'), subtitle: const Text('Review practice performance'),
            trailing: const Icon(Icons.chevron_right), onTap: canPractice ? _progress : null),
        ])),
      ],
    );
  }

  Widget _dashboard(BuildContext context) {
    final theme = Theme.of(context);
    final variant = _selected!;
    final name = _activeExam.label;
    final children = <Widget>[];
    if (_tab == 0) {
      children.add(_home(context));
    } else if (_tab == 1 && _preview) {
      children.addAll([
        Text('$name mock preview', style: theme.textTheme.headlineMedium),
        const Text('Timed sample only. Not a server-graded full examination.'),
        const SizedBox(height: 20),
        FilledButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => MockPreviewScreen(exam: _activeExam),
            ),
          ),
          child: const Text('Start sample test'),
        ),
      ]);
    } else if (_tab == 1) {
      children.addAll([
        Text('Secure mock', style: theme.textTheme.headlineMedium),
        Text(name),
        if (variant['examCode'] == 'NSCT')
          const Text(
            'NSCT practice format: 100 MCQs · 120 minutes · 10 competency areas',
          ),
        const SizedBox(height: 16),
        const StudyHero(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('PUBLISHED FULL MOCK', style: TextStyle(color: Color(0xFFD1F879), fontSize: 11, fontWeight: FontWeight.w700)),
          SizedBox(height: 8),
          Text('Exam instructions', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w700)),
          SizedBox(height: 6), Text('The server controls timing and scoring.'),
        ])),
        const ListTile(
          leading: Icon(Icons.timer_outlined),
          title: Text('Server-controlled countdown'),
          subtitle: Text('The deadline continues during interruptions.'),
        ),
        const ListTile(
          leading: Icon(Icons.shield_outlined),
          title: Text('Secure examination'),
          subtitle: Text(
            'Three-second grace period; the third counted violation finalizes the attempt.',
          ),
        ),
        const ListTile(
          leading: Icon(Icons.save_outlined),
          title: Text('Answer saving'),
          subtitle: Text('Only server-confirmed answers are graded.'),
        ),
        const ListTile(
          leading: Icon(Icons.insights_outlined),
          title: Text('Results'),
          subtitle: Text(
            'Overall marks and subject-wise performance after finalization.',
          ),
        ),
        FilledButton(
          onPressed:
              _busy || !_available('mock') || variant['examCode'] != 'NSCT'
              ? null
              : () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => LiveMockScreen(
                      session: session,
                      variant: variant,
                      topicNames: _topicNames,
                      onPracticeTopics: _catalogLoaded && _available('practice')
                          ? _openPractice
                          : null,
                    ),
                  ),
                ),
          child: const Text('Open Test'),
        ),
        if (!_available('mock'))
          const Text('Mock examinations are temporarily unavailable.'),
      ]);
    } else if (_tab == 2) {
      children.addAll([
        Text('Custom practice', style: theme.textTheme.headlineMedium),
        const Text('Practice is temporarily unavailable.'),
      ]);
    } else if (_tab == 3 && _preview) {
      children.addAll([
        Text('$name study preview', style: theme.textTheme.headlineMedium),
        const Text('Sample study material, not the live NSCT syllabus.'),
        FilledButton(
          onPressed: _study,
          child: const Text('Explore sample subjects'),
        ),
      ]);
    } else if (_tab == 3) {
      // The dedicated live courses screen owns this tab.
    } else {
      children.add(_settings());
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _back();
      },
      child: Scaffold(
        appBar: _tab == 0 || (_tab == 2 && !_preview && _available('practice'))
            ? null
            : _tab == 4
            ? AppBar(
                leading: BackButton(onPressed: () => _openTab(0)),
                title: const Text('Settings'),
              )
            : AppBar(
                title: Text.rich(
                  TextSpan(
                    text: 'Iqra',
                    children: [
                      TextSpan(
                        text: 'Verse',
                        style: TextStyle(color: theme.colorScheme.primary),
                      ),
                    ],
                  ),
                ),
              ),
        body: SafeArea(
          child: IndexedStack(
            index: _tab,
            children: [
              for (var index = 0; index < 5; index++)
                if (!_visitedTabs.contains(index))
                  const SizedBox.shrink()
                else if (index == 3 && !_preview && _catalogLoaded)
                  LiveCoursesScreen(
                    key: ValueKey('courses-${variant['id']}-${variant['activeSyllabusId']}'),
                    session: session, subjects: _subjects,
                    learningEnabled: _available('learning'),
                  )
                else if (index == 2 && _preview)
                  PracticeScreen(key: ValueKey(_activeExam), exam: _activeExam)
                else if (index == 2 && _available('practice') && _catalogLoaded)
                  LivePracticeScreen(
                    key: ValueKey('practice-${variant['id']}-${variant['activeSyllabusId']}'),
                    session: session, variant: variant, subjects: _subjects,
                    initialTopicIds: _practiceTopics, requestVersion: _practiceRequest,
                    onGraded: _invalidateProgress, embedded: true,
                  )
                else if (index == _tab)
                  ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    if (!LocalBackendSession.production)
                      const Text('Local development · server data'),
                    if (_busy && _tab != 0)
                      const Padding(
                        padding: EdgeInsets.all(8),
                        child: Center(
                          child: SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        ),
                      ),
                    if (_message != null) Text(_message!),
                    ...children,
                  ],
                )
                else
                  const SizedBox.shrink(),
            ],
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: _busy ? null : _openTab,
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.home_outlined),
              label: 'Home',
            ),
            NavigationDestination(
              icon: Icon(Icons.timer_outlined),
              label: 'Test',
            ),
            NavigationDestination(
              icon: Icon(Icons.quiz_outlined),
              label: 'Practice',
            ),
            NavigationDestination(
              icon: Icon(Icons.school_outlined),
              label: 'Courses',
            ),
            NavigationDestination(
              icon: Icon(Icons.person_outline),
              label: 'Profile',
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _editProfile() async {
    var edited = session.user?['displayName'] as String? ?? '';
    final name = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Edit profile'),
        content: TextFormField(
          initialValue: edited,
          maxLength: 200,
          onChanged: (value) => edited = value,
          decoration: const InputDecoration(labelText: 'Full name'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, edited.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (!mounted || name == null || name.isEmpty) return;
    await _run(() async {
      await session.ensureAccess();
      final response = await session.client.patch<Map<String, dynamic>>(
        'me',
        data: {'displayName': name},
      );
      if (mounted) {
        setState(() {
          session.user = response.data ?? session.user;
          _message = 'Profile updated.';
        });
      }
    });
  }

  Widget _accountHome(BuildContext context) {
    final theme = Theme.of(context);
    final name = session.user?['displayName'] ?? 'Student';
    return Scaffold(
      appBar: AppBar(
        leading: _tab == 4 ? BackButton(onPressed: () => _openTab(0)) : null,
        title: Text(_tab == 4 ? 'Settings' : 'IqraVerse'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            if (_busy)
              const Padding(
                padding: EdgeInsets.all(8),
                child: Center(
                  child: SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              ),
            if (_message != null) Text(_message!),
            if (_tab == 4) ...[
              _settings(),
            ] else ...[
              Text(
                _tab == 0
                    ? 'Welcome, $name'
                    : [
                        'Home',
                        'Mock examinations',
                        'Custom practice',
                        'Courses',
                      ][_tab],
                style: theme.textTheme.headlineMedium,
              ),
              const SizedBox(height: 16),
              if (_tab == 0) ...[
                Text(
                  _busy
                      ? 'Loading your examination…'
                      : 'Choose an examination to begin.',
                ),
                const SizedBox(height: 16),
                if (!_busy && _variants.isEmpty)
                  const Card(
                    child: ListTile(
                      leading: Icon(Icons.school_outlined),
                      title: Text('No examinations available yet'),
                      subtitle: Text(
                        'Published examinations will appear here.',
                      ),
                    ),
                  ),
                for (final variant in _variants)
                  Card(
                    child: ListTile(
                      title: Text('${variant['name']}'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: _busy ? null : () => _run(() => _choose(variant)),
                    ),
                  ),
              ] else
                const Card(
                  child: ListTile(
                    leading: Icon(Icons.info_outline),
                    title: Text('Not available yet'),
                    subtitle: Text(
                      'Available after the required learning content is published.',
                    ),
                  ),
                ),
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: _busy ? null : () => _run(_load),
                child: const Text('Refresh'),
              ),
            ],
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: _busy ? null : _openTab,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(
            icon: Icon(Icons.timer_outlined),
            label: 'Test',
          ),
          NavigationDestination(
            icon: Icon(Icons.quiz_outlined),
            label: 'Practice',
          ),
          NavigationDestination(
            icon: Icon(Icons.school_outlined),
            label: 'Courses',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            label: 'Profile',
          ),
        ],
      ),
    );
  }

  Widget _studentAuth(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final credentials = !_recovering && !_verifying;
    final heading = _recovering ? 'Reset your password' : _verifying ? 'Verify your email' : _register ? 'Create your account' : 'Welcome back';
    void changeMode(bool register, {bool verify = false}) {
      setState(() {
        _register = register;
        _verifying = verify;
        _recovering = false;
        _message = null;
        _password.clear();
        _token.clear();
      });
    }

    Future<void> submit() async {
      if (_recovering) {
        if (!RegExp(r'^[a-f0-9]{64}$').hasMatch(_token.text.trim()) || _password.text.length < 12) {
          setState(() => _message = 'Enter your email reset code and a new password of at least 12 characters.');
          return;
        }
        await _run(() async {
          await session.resetPassword(_token.text, _password.text);
          if (!mounted) return;
          changeMode(false);
          setState(() => _message = 'Password updated. Sign in to continue.');
        });
        return;
      }
      if (_verifying) {
        if (!RegExp(LocalBackendSession.production ? r'^[0-9]{6}$' : r'^[a-fA-F0-9]{64}$').hasMatch(_token.text.trim())) {
          setState(() => _message = 'Enter the verification code from your email.');
          return;
        }
        await _run(() async {
          await session.verifyEmail(_token.text, email: _email.text);
          if (!mounted) return;
          changeMode(false);
          setState(() => _message = 'Email verified. Sign in to continue.');
        });
        return;
      }
      if (!_email.text.contains('@') || _password.text.length < 8 ||
          (_register && _name.text.trim().isEmpty)) {
        setState(() => _message = 'Enter a valid email, password and required details.');
        return;
      }
      await _run(() async {
        if (_register) {
          await session.register(_email.text, _password.text, _name.text);
          if (!mounted) return;
          changeMode(false, verify: true);
          _resendAt = DateTime.now().add(const Duration(seconds: 60));
          setState(() => _message = 'Check your inbox for your verification code.');
        } else {
          try {
            await session.login(_email.text, _password.text);
          } on DioException catch (error) {
            final data = error.response?.data;
            if (data is Map && data['code'] == 'EMAIL_NOT_VERIFIED' && mounted) {
              changeMode(false, verify: true);
              setState(() => _message = 'Enter your email code or request a new one.');
              return;
            }
            rethrow;
          }
          _password.clear();
          if (mounted) setState(() {});
          await _load(useSessionUser: true);
        }
      });
    }

    return Scaffold(
      appBar: AppBar(toolbarHeight: 40, elevation: 0),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: Alignment.center,
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.primary.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Icon(Icons.auto_stories_rounded, size: 36, color: theme.colorScheme.primary),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text('IqraVerse', textAlign: TextAlign.center, style: theme.textTheme.headlineSmall?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 22),
                    Text(heading, textAlign: TextAlign.center, style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    Text(_recovering ? 'Request a reset email, then enter its code and a new password.' : _verifying
                        ? 'Enter the code sent to your email address.'
                        : _register ? 'Start your journey toward exam success.' : 'Sign in to continue your learning journey.',
                      textAlign: TextAlign.center, style: theme.textTheme.bodyMedium?.copyWith(color: colors.onSurfaceVariant)),
                    const SizedBox(height: 18),
                    if (credentials) ...[
                      const StudyHero(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('IQRAVERSE', style: TextStyle(color: Color(0xFFD1F879), fontSize: 11, fontWeight: FontWeight.w700)),
                        SizedBox(height: 8), Text('Your study space', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 21)),
                        SizedBox(height: 6), Text('Study, practice and track your progress.'),
                      ])),
                      const SizedBox(height: 18),
                    ],
                    if (_busy) const Padding(padding: EdgeInsets.all(8), child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))),
                    if (_message != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: Semantics(liveRegion: true, child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(color: colors.surfaceContainerHighest, borderRadius: BorderRadius.circular(12)),
                          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Icon(Icons.info_outline, size: 20, color: colors.primary),
                            const SizedBox(width: 10),
                            Expanded(child: Text(_message!)),
                          ]),
                        )),
                      ),
                    if (_register && !_verifying) ...[
                      TextField(controller: _name, enabled: !_busy,
                        autofillHints: const [AutofillHints.name],
                        textCapitalization: TextCapitalization.words,
                        decoration: const InputDecoration(labelText: 'Full name', prefixIcon: Icon(Icons.person_outline))),
                      const SizedBox(height: 16),
                    ],
                    TextField(controller: _email, enabled: !_busy,
                      autofillHints: const [AutofillHints.email],
                      keyboardType: TextInputType.emailAddress, autocorrect: false,
                      decoration: const InputDecoration(labelText: 'Email address', prefixIcon: Icon(Icons.mail_outline))),
                    const SizedBox(height: 16),
                    if (_verifying || _recovering)
                      TextField(controller: _token, enabled: !_busy, autocorrect: false,
                        enableSuggestions: false,
                        keyboardType: _verifying && LocalBackendSession.production ? TextInputType.number : TextInputType.text,
                        autofillHints: _verifying ? const [AutofillHints.oneTimeCode] : null,
                        inputFormatters: _verifying && LocalBackendSession.production ? [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)] : null,
                        style: _verifying ? theme.textTheme.headlineSmall?.copyWith(letterSpacing: 8) : null,
                        decoration: InputDecoration(labelText: _verifying && LocalBackendSession.production ? 'Six-digit code' : 'Email code', prefixIcon: const Icon(Icons.verified_user_outlined))),
                    if (!_verifying || _recovering)
                      TextField(controller: _password, enabled: !_busy, obscureText: _hidePassword,
                        autofillHints: [_register ? AutofillHints.newPassword : AutofillHints.password],
                        autocorrect: false, enableSuggestions: false,
                        decoration: InputDecoration(labelText: 'Password', prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            tooltip: _hidePassword ? 'Show password' : 'Hide password',
                            onPressed: () => setState(() => _hidePassword = !_hidePassword),
                            icon: Icon(_hidePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined)))),
                    if (!_register && credentials)
                      Align(alignment: Alignment.centerRight, child: TextButton(
                        onPressed: _busy ? null : () => setState(() { _recovering = true; _message = null; _password.clear(); }),
                        child: const Text('Forgot password?'),
                      ))
                    else const SizedBox(height: 20),
                    FilledButton(
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)),
                      onPressed: _busy ? null : submit,
                      child: Text(_busy ? 'Please wait…' : _recovering ? 'Reset password' : _verifying ? 'Verify email' : _register ? 'Create account' : 'Sign in')),
                    if (credentials && LocalBackendSession.production) ...[
                      const SizedBox(height: 22),
                      Row(children: [
                        Expanded(child: Divider(color: colors.outlineVariant)),
                        Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('or continue with', style: theme.textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant))),
                        Expanded(child: Divider(color: colors.outlineVariant)),
                      ]),
                      const SizedBox(height: 14),
                      if (_googleConfigured)
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                            backgroundColor: Colors.white,
                            foregroundColor: const Color(0xFF1F1F1F),
                            side: const BorderSide(color: Color(0xFF747775)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          onPressed: _busy ? null : _googleLogin,
                          child: const Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                            SizedBox(width: 22, height: 22, child: CustomPaint(painter: _GoogleMarkPainter())),
                            SizedBox(width: 12),
                            Flexible(child: Text('Continue with Google')),
                          ]),
                        )
                      else
                        const Text('Google sign-in is not configured in this build.', textAlign: TextAlign.center),
                    ],
                    if (_recovering)
                      TextButton(onPressed: _busy ? null : () => _run(() async {
                        await session.requestPasswordReset(_email.text);
                        if (mounted) setState(() => _message = 'If eligible, a reset email will be sent.');
                      }), child: const Text('Send reset email')),
                    if (_verifying)
                      TextButton(onPressed: _busy ? null : () => _run(() async {
                        if (_resendAt?.isAfter(DateTime.now()) ?? false) { if (mounted) setState(() => _message = 'Please wait 60 seconds before requesting another code.'); return; }
                        await session.resendVerification(_email.text);
                        _resendAt = DateTime.now().add(const Duration(seconds: 60));
                        if (mounted) setState(() => _message = 'If eligible, a new code will be sent. Check your inbox and spam folder.');
                      }), child: const Text('Resend code')),
                    const SizedBox(height: 16),
                    TextButton(onPressed: _busy ? null : () => changeMode(!_register && !_verifying && !_recovering),
                      child: Text(_register || _verifying || _recovering ? 'Back to sign in' : 'New here? Create an account')),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    _token.dispose();
    session.client.close(force: true);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_restoringSession) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(semanticsLabel: 'Restoring session'),
        ),
      );
    }
    if (_restoreFailed) {
      return Scaffold(body: SafeArea(child: Center(child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(_message ?? 'Unable to restore session.'),
          FilledButton(onPressed: _restoreSession, child: const Text('Retry connection')),
          TextButton(onPressed: () => setState(() => _restoreFailed = false), child: const Text('Return to sign in')),
        ]),
      ))));
    }
    final user = session.user;
    if (user != null && _needsExamSelection && _variants.length == 1) return _firstExamSelection(context);
    if (user != null && _selected != null) return _dashboard(context);
    if (LocalBackendSession.hosted && user == null) {
      return _studentAuth(context);
    }
    if (LocalBackendSession.production && user != null) {
      return _accountHome(context);
    }
    return Scaffold(
      appBar: AppBar(title: Text(LocalBackendSession.hosted ? 'My account' : 'Local backend workspace')),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          if (!LocalBackendSession.hosted) ...[
            const Text('Debug only · USB loopback · Verified test accounts only'),
            const SizedBox(height: 16),
            OutlinedButton(onPressed: _busy ? null : () => _run(_health), child: const Text('Check backend health')),
          ],
          if (_busy) const Padding(padding: EdgeInsets.all(8), child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))),
          if (_message != null) Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Text(_message!),
          ),
          if (user == null) ...[
            Text(_register ? 'Register test student' : 'Sign in',
              style: Theme.of(context).textTheme.headlineSmall),
            if (_register) TextField(controller: _name,
              decoration: const InputDecoration(labelText: 'Display name')),
            TextField(controller: _email, keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email')),
            TextField(controller: _password, obscureText: true,
              autocorrect: false, enableSuggestions: false,
              decoration: const InputDecoration(labelText: 'Password')),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : () => _run(() async {
                if (_register) {
                  await session.register(_email.text, _password.text, _name.text);
                  if (mounted) {
                    setState(() {
                      _register = false;
                      _message = LocalBackendSession.hosted ? 'Account created. Check your email and enter the verification token below.' : 'Account created. Ask the backend developer to complete test-account verification.';
                    });
                  }
                } else {
                  await session.login(_email.text, _password.text);
                  if (LocalBackendSession.hosted) {
                    if (mounted) setState(() => _message = 'Signed in successfully over Railway HTTPS.');
                  } else {
                    await _load();
                  }
                }
                _password.clear();
              }),
              child: Text(_register ? 'Register' : 'Sign in'),
            ),
            TextButton(onPressed: _busy ? null : () => setState(() => _register = !_register),
              child: Text(_register ? 'Return to login' : 'Create test account')),
            if (LocalBackendSession.hosted) ...[
              const SizedBox(height: 20),
              const Text('Verify email'),
              TextField(controller: _token, autocorrect: false, enableSuggestions: false, decoration: const InputDecoration(labelText: 'Verification token from email')),
              OutlinedButton(onPressed: _busy ? null : () => _run(() async {
                await session.verifyEmail(_token.text, email: _email.text);
                _token.clear();
                if (mounted) setState(() { _register = false; _message = 'Email verified. You can sign in now.'; });
              }), child: const Text('Verify email')),
              TextButton(onPressed: _busy ? null : () => _run(() async {
                await session.resendVerification(_email.text);
                if (mounted) setState(() => _message = 'If eligible, a verification email will be sent. Check your inbox.');
              }), child: const Text('Resend verification')),
            ],
            TextButton(onPressed: _busy ? null : () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const RecoveryScreen())),
              child: const Text('Forgot password?')),
          ] else ...[
            Text('Welcome, ${user['displayName'] ?? 'Student'}',
              style: Theme.of(context).textTheme.headlineSmall),
            Text('${user['email'] ?? ''}'),
            const SizedBox(height: 16),
            if (LocalBackendSession.hosted) ...[
              const Text('Your account is ready. Learning and examinations will become available when published.'),
              FilledButton(onPressed: _busy ? null : () => _run(() async { await _load(); if (mounted) setState(() => _message = 'Profile updated.'); }), child: const Text('Refresh profile')),
            ] else ...[
              FilledButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Reload published examinations')),
              if (_variants.isEmpty) const Text('No published variants loaded.'),
            ],
            for (final variant in _variants)
              Card(child: ListTile(
                title: Text('${variant['name']}'),
                subtitle: Text('${variant['syllabusEdition']}'),
                onTap: _busy ? null : () => _run(() => _choose(variant)),
              )),
            OutlinedButton(onPressed: _busy ? null : () => _run(() async {
              try { await session.logout(); } finally { _variants = []; }
            }), child: const Text('Sign out')),
          ],
        ],
      )),
    );
  }
}

class _CourseProgressScreen extends StatefulWidget {
  const _CourseProgressScreen({required this.session, required this.variant, required this.subjects});
  final LocalBackendSession session;
  final Map<String, dynamic> variant;
  final List<Map<String, dynamic>> subjects;
  @override
  State<_CourseProgressScreen> createState() => _CourseProgressScreenState();
}

class _CourseProgressScreenState extends State<_CourseProgressScreen> {
  Future<Map<String, dynamic>>? _data;
  Future<Map<String, dynamic>> _load() => LivePracticeRepository(widget.session).progress(widget.variant['id'] as String, widget.variant['activeSyllabusId'] as String);
  @override
  void initState() { super.initState(); _data = _load(); }
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('My progress')),
    body: SafeArea(child: FutureBuilder<Map<String, dynamic>>(
      future: _data,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snapshot.hasError) {
          return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Text('Unable to load progress.'),
            TextButton(
              onPressed: () {
                final request = _load();
                setState(() { _data = request; });
              },
              child: const Text('Retry'),
            ),
          ]));
        }
        final rows = (snapshot.data?['topics'] as List? ?? []).whereType<Map>().toList();
        return ListView(padding: const EdgeInsets.all(20), children: [
          Text('My progress', style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 6),
          const Text('Practice accuracy by subject and topic.'),
          const SizedBox(height: 12),
          for (final subject in widget.subjects) Builder(builder: (context) {
            final topics = (subject['topics'] as List? ?? []).whereType<Map>().toList();
            final ids = topics.map((t) => t['id']).toSet();
            final stats = rows.where((r) => ids.contains(r['topicId'])).toList();
            final practiced = stats.where((r) => (r['distinctAnswered'] as num? ?? 0) > 0).length;
            return Card(child: ListTile(
              leading: const Icon(Icons.insights_outlined), title: Text('${subject['name']}'),
              subtitle: Text('$practiced of ${topics.length} topics practiced'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
                appBar: AppBar(title: Text('${subject['name']}')),
                body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
                  for (final topic in topics) Builder(builder: (context) {
                    final matches = stats.where((r) => r['topicId'] == topic['id']);
                    final row = matches.isEmpty ? <dynamic,dynamic>{} : matches.first;
                    return Card(child: ListTile(title: Text('${topic['name']}'), subtitle: Text('${row['distinctAnswered'] ?? 0} answered · ${row['status'] ?? 'Not practiced'}'), trailing: Text(row['accuracy'] == null ? '—' : "${row['accuracy']}%")));
                  }),
                ])),
              ))),
            ));
          }),
        ]);
      },
    )),
  );
}

class _GoogleMarkPainter extends CustomPainter {
  const _GoogleMarkPainter();
  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 48, size.height / 48);
    final paint = Paint()..style = PaintingStyle.fill;
    void part(Color color, Path path) {
      paint.color = color;
      canvas.drawPath(path, paint);
    }
    part(const Color(0xFF4285F4), Path()..moveTo(43.6,24.5)..cubicTo(43.6,23.1,43.5,21.7,43.2,20.3)..lineTo(24,20.3)..lineTo(24,28.3)..lineTo(35,28.3)..cubicTo(34.4,31,33,33,30.9,34.5)..lineTo(30.9,39.7)..lineTo(37.6,39.7)..cubicTo(41.5,36.1,43.6,30.8,43.6,24.5)..close());
    part(const Color(0xFF34A853), Path()..moveTo(24,44)..cubicTo(29.5,44,34.1,42.2,37.6,39.1)..lineTo(30.9,33.9)..cubicTo(29,35.2,26.7,36,24,36)..cubicTo(18.6,36,14,32.4,12.5,27.5)..lineTo(5.6,27.5)..lineTo(5.6,32.9)..cubicTo(9,39.5,15.9,44,24,44)..close());
    part(const Color(0xFFFBBC05), Path()..moveTo(12.5,27.5)..cubicTo(11.7,25.2,11.7,22.8,12.5,20.5)..lineTo(12.5,15.1)..lineTo(5.6,15.1)..cubicTo(3.5,19.6,3.5,28.4,5.6,32.9)..close());
    part(const Color(0xFFEA4335), Path()..moveTo(24,12)..cubicTo(27,12,29.7,13.1,31.8,15.1)..lineTo(37.7,9.2)..cubicTo(34.2,5.9,29.5,4,24,4)..cubicTo(15.9,4,9,8.5,5.6,15.1)..lineTo(12.5,20.5)..cubicTo(14,15.6,18.6,12,24,12)..close());
    canvas.restore();
  }
  @override
  bool shouldRepaint(covariant _GoogleMarkPainter oldDelegate) => false;
}
