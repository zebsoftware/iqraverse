import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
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
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _token = TextEditingController();
  bool _busy = false;
  bool _verifying = false;
  bool _hidePassword = true;
  bool _recovering = false;
  Map<String, dynamic> _capabilities = {};
  DateTime? _resendAt;
  bool _available(String key) => !LocalBackendSession.production || _capabilities[key] == true;
  late bool _register = widget.register;
  int _tab = 0;
  Exam _activeExam = Exam.nsct;
  bool get _preview => _activeExam != Exam.nsct;
  DateTime? _lastBack;
  void _openTab(int index) {
    if (index == _tab) return;
    setState(() { _tab = index; _lastBack = null; });
  }
  void _back() {
    if (_tab != 0) {
      setState(() { _tab = 0; _lastBack = null; });
      return;
    }
    final now = DateTime.now();
    if (_lastBack != null && now.difference(_lastBack!) < const Duration(seconds: 2)) {
      SystemNavigator.pop();
      return;
    }
    _lastBack = now;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Press back again to exit')));
  }
  Future<void> _openLessons(String topicId, String title) async {
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => TopicLearningScreen(session: session, topicId: topicId, title: title),
    ));
  }

  void _study() {
    if (_preview) {
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(appBar: AppBar(title: Text('${_activeExam.label} · Preview')), body: StudyScreen(exam: _activeExam))));
      return;
    }
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
      appBar: AppBar(title: const Text('Study syllabus')),
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
        for (final subject in _subjects) Card(child: ExpansionTile(title: Text('${subject['name']}'),
          children: [for (final topic in (subject['topics'] as List? ?? []))
            ListTile(title: Text('${topic['name']}'), subtitle: Text('${topic['chapterName']}'),
              trailing: const Icon(Icons.chevron_right),
              onTap: LocalBackendSession.production && _available('learning') && topic['id'] is String ? () => _openLessons(topic['id'] as String, '${topic['name']}') : null)])),
      ])),
    )));
  }
  Map<String, dynamic>? _selected;
  List<Map<String, dynamic>> _subjects = [];
  bool _catalogLoaded = false;
  String? _message;
  List<Map<String, dynamic>> _variants = [];

  Future<void> _run(Future<void> Function() action) async {
    if (_busy || !mounted) return;
    setState(() { _busy = true; _message = null; });
    try {
      await action();
    } catch (error) {
      if (mounted) setState(() => _message = LocalBackendSession.safeError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void initState() {
    super.initState();
    if (LocalBackendSession.production) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _run(() async {
            if (await session.restore()) await _load();
          });
        }
      });
    }
  }

  Future<void> _progress() async {
    if (_preview) {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AnalyticsScreen(exam: _activeExam)));
      return;
    }
    final v = _selected;
    if (v == null) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => _CourseProgressScreen(session: session, variant: v, subjects: _subjects)));
  }

  Future<void> _health() async {
    final response = await session.client.get<Map<String, dynamic>>('health');
    if (response.data?['status'] != 'ok') {
      throw const FormatException('Unexpected health response.');
    }
    if (mounted) setState(() => _message = 'Backend reachable · health OK');
  }

  Future<void> _load() async {
    await session.ensureAccess();
    final account = await session.client.get<Map<String, dynamic>>('me');
    final caps = LocalBackendSession.production ? (await session.client.get<Map<String, dynamic>>('capabilities')).data ?? <String, dynamic>{} : <String, dynamic>{};
    final variants = LocalBackendSession.staging || (LocalBackendSession.production && caps['catalog'] != true) ? <Map<String, dynamic>>[] : await CatalogRepository(session.client).variants();
    if (!mounted) return;
    setState(() {
      session.user = account.data ?? session.user;
      _capabilities = caps;
      _variants = variants;
      _selected = null;
      _subjects = [];
      _catalogLoaded = false;
    });
    if (LocalBackendSession.production && variants.length == 1) await _choose(variants.single);
  }

  Future<void> _choose(Map<String, dynamic> variant) async {
    await session.ensureAccess();
    final subjects = await CatalogRepository(session.client).subjects(
      variant['id'] as String, syllabusVersionId: variant['activeSyllabusId'] as String,
    );
    if (!mounted) return;
    setState(() {
      _selected = variant; _subjects = subjects; _catalogLoaded = true; _tab = 0; _lastBack = null;
    });
  }

  Widget _examDropdown() => DropdownButton<Exam>(
    value: _activeExam,
    isExpanded: true,
    onChanged: _busy ? null : (exam) {
      if (exam != null) setState(() { _activeExam = exam; });
    },
    items: [for (final exam in Exam.values)
      DropdownMenuItem(value: exam, child: Text(exam.label))],
  );

  Widget _panel(Widget child) => Card(child: Padding(
    padding: const EdgeInsets.all(18), child: child,
  ));

  Widget _settings(BuildContext context, {required bool catalog}) {
    final theme = Theme.of(context);
    final mode = ref.watch(themeModeProvider);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Profile & Settings', style: theme.textTheme.headlineMedium),
      const Text('Manage your account and preferences'),
      const SizedBox(height: 20),
      _panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const CircleAvatar(radius: 24, child: Icon(Icons.person_outline)),
        const SizedBox(height: 12),
        Text('${session.user?['displayName'] ?? 'Student'}', style: theme.textTheme.titleLarge),
        Text('${session.user?['email'] ?? ''}'),
        if (LocalBackendSession.production) TextButton(onPressed: _busy ? null : _editProfile, child: const Text('Edit profile')),
      ])),
      if (catalog) _panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('CURRENT EXAM', style: theme.textTheme.labelLarge),
        _examDropdown(),
        Text(_preview ? 'Sample preview' : 'Live examination'),
      ])),
      _panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('APPEARANCE', style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        const Text('Choose your preferred theme'),
        const SizedBox(height: 12),
        Wrap(spacing: 12, children: [
          for (final choice in [ThemeMode.light, ThemeMode.dark])
            ChoiceChip(
              avatar: Icon(choice == ThemeMode.light ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
              label: Text(choice == ThemeMode.light ? 'Light' : 'Dark'),
              selected: mode == choice,
              onSelected: (_) => ref.read(themeModeProvider.notifier).select(choice),
            ),
        ]),
      ])),
      _panel(const ListTile(leading: Icon(Icons.info_outline), title: Text('About IqraVerse'), subtitle: Text('Learn · Practice · Achieve'))),
      OutlinedButton.icon(onPressed: _busy ? null : () => _run(() async {
        try { await session.logout(); } finally {
          _variants = []; _selected = null; _subjects = []; _capabilities = {}; _catalogLoaded = false; _tab = 0;
        }
      }), icon: const Icon(Icons.logout), label: const Text('Sign out')),
    ]);
  }

  Widget _dashboard(BuildContext context) {
    final theme = Theme.of(context);
    final variant = _selected!;
    final name = _activeExam.label;
    final children = <Widget>[];
    if (_tab == 0) {
      final hour = DateTime.now().hour;
      final greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
      final topicCount = _subjects.fold<int>(0, (n, s) => n + ((s['topics'] as List?)?.length ?? 0));
      children.addAll([
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('IqraVerse · $greeting', style: theme.textTheme.titleSmall?.copyWith(color: theme.colorScheme.primary)),
            Text('${session.user?['displayName'] ?? 'Student'}', style: theme.textTheme.headlineMedium),
          ])),
          const SizedBox(width: 12),
          SizedBox(width: 104, child: _examDropdown()),
        ]),
        const SizedBox(height: 20),
        if (_preview) const Text('Preview exam · sample content only'),
        _panel(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('CONTINUE LEARNING', style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.secondary)),
          const SizedBox(height: 12),
          Text('Explore your syllabus', style: theme.textTheme.headlineSmall),
          Text(_preview ? 'Sample study material' : '${_subjects.length} subjects · $topicCount topics'),
          const SizedBox(height: 18),
          Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: _study, child: const Text('Study'))),
        ])),
        _panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('RECOMMENDED NEXT', style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.secondary)),
          const SizedBox(height: 8),
          Text('Build a focused practice quiz', style: theme.textTheme.titleLarge),
          const Text('Choose topics to strengthen your knowledge.'),
          TextButton(onPressed: _preview || _available('practice') ? () => _openTab(2) : null, child: const Text('Open practice')),
        ])),
        const SizedBox(height: 8),
        LayoutBuilder(builder: (context, constraints) {
          final width = (constraints.maxWidth - 16) / 3;
          final tiles = <Widget>[
            for (final action in <(IconData, String, String, VoidCallback?)>[
              (Icons.menu_book_outlined, 'Syllabus', _preview ? 'Preview' : '$topicCount topics', _study),
              (Icons.quiz_outlined, 'Build quiz', 'Your topics', _preview || _available('practice') ? () => _openTab(2) : null),
              (Icons.timer_outlined, 'Mock exam', _preview ? 'Sample' : 'Full test', () => _openTab(1)),
            ]) SizedBox(width: width < 100 ? constraints.maxWidth : width, child: Card(child: InkWell(
              onTap: action.$4, borderRadius: BorderRadius.circular(18),
              child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(action.$1, color: theme.colorScheme.primary),
                const SizedBox(height: 10),
                Text(action.$2, style: theme.textTheme.titleSmall),
                Text(action.$3, style: theme.textTheme.bodySmall),
              ])),
            ))),
          ];
          return Wrap(spacing: 8, runSpacing: 8, children: tiles);
        }),
        _panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Your performance', style: theme.textTheme.titleLarge),
          const Text('Review your practice accuracy and identify topics that need attention.'),
          TextButton(onPressed: _preview || _available('practice') ? _progress : null, child: const Text('View progress')),
        ])),
      ]);
    } else if (_tab == 1 && _preview) {
      children.addAll([Text('$name mock preview', style: theme.textTheme.headlineMedium), const Text('Timed sample only. Not a server-graded full examination.'), const SizedBox(height: 20), FilledButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MockPreviewScreen(exam: _activeExam))), child: const Text('Start sample test'))]);
    } else if (_tab == 1) {
      children.addAll([
        Text('Full mock examination', style: theme.textTheme.headlineMedium),
        Text(name),
        if (variant['examCode'] == 'NSCT') const Text('NSCT practice format: 100 MCQs · 120 minutes · 10 competency areas'),
        const SizedBox(height: 16),
        Text('Before you begin', style: theme.textTheme.titleLarge),
        const ListTile(leading: Icon(Icons.timer_outlined), title: Text('Server-controlled countdown'), subtitle: Text('The deadline continues during interruptions.')),
        const ListTile(leading: Icon(Icons.shield_outlined), title: Text('Secure examination'), subtitle: Text('Three-second grace period; the third counted violation finalizes the attempt.')),
        const ListTile(leading: Icon(Icons.save_outlined), title: Text('Answer saving'), subtitle: Text('Only server-confirmed answers are graded.')),
        const ListTile(leading: Icon(Icons.insights_outlined), title: Text('Results'), subtitle: Text('Overall marks and subject-wise performance after finalization.')),
        FilledButton(onPressed: _busy || !_available('mock') || variant['examCode'] != 'NSCT' ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => LiveMockScreen(session: session, variant: variant))), child: const Text('Open Test')),
        if (!_available('mock')) const Text('Mock examinations are temporarily unavailable.'),
      ]);
    } else if (_tab == 2) {
      children.addAll([Text('Custom practice', style: theme.textTheme.headlineMedium), const Text('Practice is temporarily unavailable.')]);
    } else if (_tab == 3 && _preview) {
      children.addAll([Text('$name study preview', style: theme.textTheme.headlineMedium), const Text('Sample study material, not the live NSCT syllabus.'), FilledButton(onPressed: _study, child: const Text('Explore sample subjects'))]);
    } else if (_tab == 3) {
      // The dedicated live courses screen owns this tab.
    } else {
      children.add(_settings(context, catalog: true));
    }
    return PopScope(canPop: false, onPopInvokedWithResult: (didPop, result) { if (!didPop) _back(); }, child: Scaffold(
      appBar: AppBar(title: Text.rich(TextSpan(text: 'Iqra', children: [
        TextSpan(text: 'Verse', style: TextStyle(color: theme.colorScheme.primary)),
      ]))),
      body: SafeArea(child: _tab == 3 && !_preview ? LiveCoursesScreen(session: session, subjects: _subjects, learningEnabled: _available('learning')) : _tab == 2 && _preview ? PracticeScreen(key: ValueKey(_activeExam), exam: _activeExam) : _tab == 2 && _available('practice') ? LivePracticeScreen(session: session, variant: variant, embedded: true) : ListView(padding: const EdgeInsets.all(20), children: [
        if (!LocalBackendSession.production) const Text('Local development · server data'),
        if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))),
        if (_message != null) Text(_message!),
        ...children,
      ])),
      bottomNavigationBar: NavigationBar(selectedIndex: _tab,
        onDestinationSelected: _busy ? null : _openTab,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.timer_outlined), label: 'Test'),
          NavigationDestination(icon: Icon(Icons.quiz_outlined), label: 'Practice'),
          NavigationDestination(icon: Icon(Icons.school_outlined), label: 'Courses'),
          NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
        ]),
    ));
  }


  Future<void> _editProfile() async {
    final controller = TextEditingController(text: session.user?['displayName'] as String? ?? '');
    String? name;
    try {
      name = await showDialog<String>(context: context, builder: (context) => AlertDialog(
        title: const Text('Edit profile'),
        content: TextField(controller: controller, maxLength: 200, decoration: const InputDecoration(labelText: 'Full name')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: const Text('Save')),
        ],
      ));
    } finally { controller.dispose(); }
    if (!mounted || name == null || name.isEmpty) return;
    await _run(() async {
      await session.ensureAccess();
      final response = await session.client.patch<Map<String, dynamic>>('me', data: {'displayName': name});
      if (mounted) setState(() { session.user = response.data ?? session.user; _message = 'Profile updated.'; });
    });
  }

  Widget _accountHome(BuildContext context) {
    final theme = Theme.of(context);
    final name = session.user?['displayName'] ?? 'Student';
    return Scaffold(
      appBar: AppBar(title: const Text('IqraVerse')),
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(24), children: [
        if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))),
        if (_message != null) Text(_message!),
        if (_tab == 4) ...[
          _settings(context, catalog: false),
        ] else ...[
          Text(_tab == 0 ? 'Welcome, $name' : ['Home','Mock examinations','Custom practice','Courses'][_tab], style: theme.textTheme.headlineMedium),
          const SizedBox(height: 16),
          if (_tab == 0) ...[
            const Text('Choose an examination to begin your learning journey.'),
            const SizedBox(height: 16),
            if (_variants.isEmpty) const Card(child: ListTile(leading: Icon(Icons.school_outlined), title: Text('No examinations available yet'), subtitle: Text('Published examinations will appear here.'))),
            for (final variant in _variants) Card(child: ListTile(title: Text('${variant['name']}'), trailing: const Icon(Icons.chevron_right), onTap: _busy ? null : () => _run(() => _choose(variant)))),
          ] else
            const Card(child: ListTile(leading: Icon(Icons.info_outline), title: Text('Not available yet'), subtitle: Text('Available after the required learning content is published.'))),
          const SizedBox(height: 16),
          OutlinedButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Refresh')),
        ],
      ])),
      bottomNavigationBar: NavigationBar(selectedIndex: _tab, onDestinationSelected: _busy ? null : _openTab, destinations: const [
        NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
        NavigationDestination(icon: Icon(Icons.timer_outlined), label: 'Test'),
        NavigationDestination(icon: Icon(Icons.quiz_outlined), label: 'Practice'),
        NavigationDestination(icon: Icon(Icons.school_outlined), label: 'Courses'),
        NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
      ]),
    );
  }

  Widget _studentAuth(BuildContext context) {
    final theme = Theme.of(context);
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
          await _load();
        }
      });
    }

    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 12, 24, 32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: Alignment.center,
                      child: Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.primary.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Icon(Icons.auto_stories_rounded, size: 36, color: theme.colorScheme.primary),
                      ),
                    ),
                    const SizedBox(height: 24),
                    Text('IqraVerse', textAlign: TextAlign.center, style: theme.textTheme.headlineSmall?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 12),
                    Text(heading, style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    Text(_recovering ? 'Request a reset email, then enter its code and a new password.' : _verifying
                        ? 'Enter the code sent to your email address.'
                        : _register ? 'Start your journey toward exam success.' : 'Sign in to continue your learning journey.',
                      style: theme.textTheme.bodyMedium),
                    const SizedBox(height: 28),
                    if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))),
                    if (_message != null) Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: Text(_message!),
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
                    const SizedBox(height: 24),
                    FilledButton(onPressed: _busy ? null : submit,
                      child: Text(_recovering ? 'Reset password' : _verifying ? 'Verify email' : _register ? 'Create account' : 'Sign in')),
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
                    if (!_register && !_verifying && !_recovering)
                      TextButton(onPressed: _busy ? null : () => setState(() { _recovering = true; _message = null; _password.clear(); }), child: const Text('Forgot password?')),
                    const SizedBox(height: 8),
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
    final user = session.user;
    if (user != null && _selected != null && _catalogLoaded) return _dashboard(context);
    if (LocalBackendSession.hosted && user == null) return _studentAuth(context);
    if (LocalBackendSession.production && user != null) return _accountHome(context);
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
          if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))),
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
            TextButton(onPressed: () => setState(() => _data = _load()), child: const Text('Retry')),
          ]));
        }
        final rows = (snapshot.data?['topics'] as List? ?? []).whereType<Map>().toList();
        return ListView(padding: const EdgeInsets.all(20), children: [
          Text('Your courses', style: Theme.of(context).textTheme.headlineSmall),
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
