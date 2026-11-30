import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../curriculum/data/catalog_repository.dart';
import '../../practice/presentation/live_practice_screen.dart';
import '../../mock_tests/presentation/live_mock_screen.dart';
import 'auth_screen.dart';

class LocalBackendScreen extends StatefulWidget {
  const LocalBackendScreen({super.key, this.register = false});
  final bool register;

  @override
  State<LocalBackendScreen> createState() => _LocalBackendScreenState();
}

class _LocalBackendScreenState extends State<LocalBackendScreen> {
  final session = LocalBackendSession();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _token = TextEditingController();
  bool _busy = false;
  bool _verifying = false;
  bool _hidePassword = true;
  bool _recovering = false;
  late bool _register = widget.register;
  int _tab = 0;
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
    await _run(() async {
      await session.ensureAccess();
      final response = await session.client.get<List<dynamic>>('learning/topics/${Uri.encodeComponent(topicId)}/lessons');
      final lessons = response.data ?? [];
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
          if (lessons.isEmpty) const Text('No published lessons for this topic yet.'),
          for (final lesson in lessons)
            Card(child: ListTile(title: Text('${lesson['title']}'), subtitle: Text('${lesson['summary']}'),
              onTap: () async {
                try {
                  await session.ensureAccess();
                  final detail = await session.client.get<Map<String, dynamic>>('learning/lessons/${Uri.encodeComponent(lesson['id'] as String)}');
                  if (!context.mounted) return;
                  final data = detail.data ?? {};
                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
                    appBar: AppBar(title: Text('${data['title'] ?? ''}')),
                    body: SafeArea(child: ListView(padding: const EdgeInsets.all(24), children: [
                      Text('${data['bodyText'] ?? ''}'),
                      const SizedBox(height: 24),
                      Text('Source: ${data['sourceTitle'] ?? ''}'),
                    ])),
                  )));
                } catch (error) {
                  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(LocalBackendSession.safeError(error))));
                }
              })),
        ])),
      )));
    });
  }

  void _study() {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
      appBar: AppBar(title: const Text('Study syllabus')),
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
        for (final subject in _subjects) Card(child: ExpansionTile(title: Text('${subject['name']}'),
          children: [for (final topic in (subject['topics'] as List? ?? []))
            ListTile(title: Text('${topic['name']}'), subtitle: Text('${topic['chapterName']}'),
              trailing: const Icon(Icons.chevron_right),
              onTap: LocalBackendSession.production && topic['id'] is String ? () => _openLessons(topic['id'] as String, '${topic['name']}') : null)])),
      ])),
    )));
  }
  Map<String, dynamic>? _selected;
  List<Map<String, dynamic>> _subjects = [];
  bool _catalogLoaded = false;
  String? _message;
  List<Map<String, dynamic>> _variants = [];

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() { _busy = true; _message = null; });
    try {
      await action();
    } catch (error) {
      if (mounted) setState(() => _message = LocalBackendSession.safeError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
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
    final variants = LocalBackendSession.staging ? <Map<String, dynamic>>[] : await CatalogRepository(session.client).variants();
    if (!mounted) return;
    setState(() {
      session.user = account.data ?? session.user;
      _variants = variants;
      _selected = null;
      _subjects = [];
      _catalogLoaded = false;
    });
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

  void _practice() {
    final variant = _selected;
    if (variant == null || _busy) return;
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) =>
      LivePracticeScreen(session: session, variant: variant)));
  }

  Widget _dashboard(BuildContext context) {
    final theme = Theme.of(context);
    final variant = _selected!;
    final name = '${variant['name']}';
    final children = <Widget>[];
    if (_tab == 0) {
      children.addAll([
        Text('Ready to learn?', style: theme.textTheme.headlineMedium),
        Text('Welcome, ${session.user?['displayName'] ?? 'Student'}'),
        const SizedBox(height: 16),
        Card(child: ListTile(leading: Icon(Icons.school_outlined, color: theme.colorScheme.primary),
          title: const Text('Active workspace'), subtitle: Text("$name · ${variant['syllabusEdition']}"))),
        Card(child: Padding(padding: const EdgeInsets.all(20), child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Build a strong foundation', style: theme.textTheme.titleLarge),
            const Text('Explore your published syllabus and practice at your own pace.'),
            const SizedBox(height: 12),
            FilledButton(onPressed: _study, child: const Text('Explore syllabus')),
          ],
        ))),
        Text('Quick actions', style: theme.textTheme.titleLarge),
        Card(child: ListTile(leading: const Icon(Icons.quiz_outlined), title: const Text('Build my quiz'),
          subtitle: const Text('Server practice, results and progress'), onTap: _practice)),
        Card(child: ListTile(leading: const Icon(Icons.shield_outlined), title: const Text('Mock examination'),
          subtitle: const Text('Fixed pattern · Secure mode'), onTap: () => _openTab(1))),
        Card(child: ListTile(leading: const Icon(Icons.insights_outlined), title: const Text('My progress'),
          subtitle: const Text('Open server practice and load performance'), onTap: _practice)),
      ]);
    } else if (_tab == 1) {
      children.addAll([
        Text('Full mock examination', style: theme.textTheme.headlineMedium),
        Text(name),
        if (variant['examCode'] == 'NSCT') const Text('Planned NSCT format: 100 MCQs · 120 minutes · 10 competency areas'),
        const SizedBox(height: 16),
        Text('Before you begin', style: theme.textTheme.titleLarge),
        const ListTile(leading: Icon(Icons.timer_outlined), title: Text('Server-controlled countdown'), subtitle: Text('The deadline continues during interruptions.')),
        const ListTile(leading: Icon(Icons.shield_outlined), title: Text('Secure examination'), subtitle: Text('Three-second grace period; the third counted violation finalizes the attempt.')),
        const ListTile(leading: Icon(Icons.save_outlined), title: Text('Answer saving'), subtitle: Text('Only server-confirmed answers are graded.')),
        const ListTile(leading: Icon(Icons.insights_outlined), title: Text('Results'), subtitle: Text('Overall marks and subject-wise performance after finalization.')),
        FilledButton(onPressed: _busy || variant['examCode'] != 'NSCT' ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => LiveMockScreen(session: session, variant: variant))), child: const Text('Open Test')),
        const Text('Available when an approved full mock is published.'),
      ]);
    } else if (_tab == 2) {
      children.addAll([Text('Custom practice', style: theme.textTheme.headlineMedium),
        const Text('Select topics, difficulty and question count.'),
        FilledButton(onPressed: _practice, child: const Text('Build my quiz'))]);
    } else if (_tab == 3) {
      children.addAll([Text('Courses', style: theme.textTheme.headlineMedium),
        const Text('Published courses are not connected yet.')]);
    } else {
      children.addAll([
        Text('${session.user?['displayName'] ?? 'Student'}', style: theme.textTheme.headlineSmall),
        Text('${session.user?['email'] ?? ''}'),
        const SizedBox(height: 16),
        Text('Examination preferences', style: theme.textTheme.titleLarge),
        for (final candidate in _variants) Card(child: ListTile(
          title: Text('${candidate['name']}'), subtitle: Text('${candidate['syllabusEdition']}'),
          trailing: candidate['id'] == variant['id'] ? const Icon(Icons.check) : const Icon(Icons.chevron_right),
          onTap: _busy ? null : () => _run(() => _choose(candidate)))),
        OutlinedButton(onPressed: _busy ? null : () => _run(() async {
          try { await session.logout(); } finally {
            _variants = []; _selected = null; _subjects = []; _catalogLoaded = false;
          }
        }), child: const Text('Sign out')),
      ]);
    }
    return PopScope(canPop: false, onPopInvokedWithResult: (didPop, result) { if (!didPop) _back(); }, child: Scaffold(
      appBar: AppBar(title: Text.rich(TextSpan(text: 'Iqra', children: [
        TextSpan(text: 'Verse', style: TextStyle(color: theme.colorScheme.primary)),
      ]))),
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
        if (!LocalBackendSession.production) const Text('Local development · server data'),
        if (_busy) const LinearProgressIndicator(),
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
        if (!RegExp(r'^[a-f0-9]{64}(r'^[a-fA-F0-9]{64} {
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
          if (_busy) const LinearProgressIndicator(),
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
                await session.verifyEmail(_token.text);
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
            if (LocalBackendSession.staging) ...[
              const Text('Your account is ready. Learning and examinations will become available when published.'),
              FilledButton(onPressed: _busy ? null : () => _run(() async { await _load(); if (mounted) setState(() => _message = 'Profile updated.'); }), child: const Text('Refresh profile')),
            ] else ...[
              FilledButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Reload published examinations')),
              if (_variants.isEmpty) const Text('No examinations are available yet.'),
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
).hasMatch(_token.text.trim())) {
          setState(() => _message = 'Enter the complete verification code from your email.');
          return;
        }
        await _run(() async {
          await session.verifyEmail(_token.text);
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
          setState(() => _message = 'Check your inbox for your verification code.');
        } else {
          await session.login(_email.text, _password.text);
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
                      alignment: Alignment.centerLeft,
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
                    Text('IqraVerse', style: theme.textTheme.titleLarge?.copyWith(color: theme.colorScheme.primary)),
                    const SizedBox(height: 12),
                    Text(heading, style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    Text(_recovering ? 'Request a reset email, then enter its code and a new password.' : _verifying
                        ? 'Enter the code sent to your email address.'
                        : _register ? 'Start your journey toward exam success.' : 'Sign in to continue your learning journey.',
                      style: theme.textTheme.bodyMedium),
                    const SizedBox(height: 28),
                    if (_busy) const LinearProgressIndicator(),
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
                        decoration: const InputDecoration(labelText: 'Verification code', prefixIcon: Icon(Icons.verified_user_outlined)))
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
                        await session.resendVerification(_email.text);
                        if (mounted) setState(() => _message = 'If eligible, a new code will be sent. Check your inbox and spam folder.');
                      }), child: const Text('Resend code')),
                    if (!_register && !_verifying && !_recovering)
                      TextButton(onPressed: _busy ? null : () => setState(() { _recovering = true; _message = null; _password.clear(); }), child: const Text('Forgot password?')),
                    if (!_register && !_verifying && !_recovering)
                      TextButton(onPressed: _busy ? null : () => changeMode(false, verify: true),
                        child: const Text('Need to verify your email?')),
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
          if (_busy) const LinearProgressIndicator(),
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
                await session.verifyEmail(_token.text);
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
).hasMatch(_token.text.trim()) || _password.text.length < 12) {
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
        if (!RegExp(r'^[a-fA-F0-9]{64} {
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
          if (_busy) const LinearProgressIndicator(),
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
                await session.verifyEmail(_token.text);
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
            if (LocalBackendSession.staging) ...[
              const Text('Your account is ready. Learning and examinations will become available when published.'),
              FilledButton(onPressed: _busy ? null : () => _run(() async { await _load(); if (mounted) setState(() => _message = 'Profile updated.'); }), child: const Text('Refresh profile')),
            ] else ...[
              FilledButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Reload published examinations')),
              if (_variants.isEmpty) const Text('No examinations are available yet.'),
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
).hasMatch(_token.text.trim())) {
          setState(() => _message = 'Enter the complete verification code from your email.');
          return;
        }
        await _run(() async {
          await session.verifyEmail(_token.text);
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
          setState(() => _message = 'Check your inbox for your verification code.');
        } else {
          await session.login(_email.text, _password.text);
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
                      alignment: Alignment.centerLeft,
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
                    Text('IqraVerse', style: theme.textTheme.titleLarge?.copyWith(color: theme.colorScheme.primary)),
                    const SizedBox(height: 12),
                    Text(heading, style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    Text(_verifying
                        ? 'Enter the code sent to your email address.'
                        : _register ? 'Start your journey toward exam success.' : 'Sign in to continue your learning journey.',
                      style: theme.textTheme.bodyMedium),
                    const SizedBox(height: 28),
                    if (_busy) const LinearProgressIndicator(),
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
                    if (_verifying)
                      TextField(controller: _token, enabled: !_busy, autocorrect: false,
                        enableSuggestions: false,
                        decoration: const InputDecoration(labelText: 'Verification code', prefixIcon: Icon(Icons.verified_user_outlined)))
                    else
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
                      child: Text(_verifying ? 'Verify email' : _register ? 'Create account' : 'Sign in')),
                    if (_verifying)
                      TextButton(onPressed: _busy ? null : () => _run(() async {
                        await session.resendVerification(_email.text);
                        if (mounted) setState(() => _message = 'If eligible, a new code will be sent. Check your inbox and spam folder.');
                      }), child: const Text('Resend code')),
                    if (!_register && !_verifying)
                      TextButton(onPressed: _busy ? null : () => changeMode(false, verify: true),
                        child: const Text('Need to verify your email?')),
                    const SizedBox(height: 8),
                    TextButton(onPressed: _busy ? null : () => changeMode(!_register && !_verifying),
                      child: Text(_register || _verifying ? 'Back to sign in' : 'New here? Create an account')),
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
          if (_busy) const LinearProgressIndicator(),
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
                await session.verifyEmail(_token.text);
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
