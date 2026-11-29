import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../curriculum/data/catalog_repository.dart';
import '../../practice/presentation/live_practice_screen.dart';
import 'auth_screen.dart';

class LocalBackendScreen extends StatefulWidget {
  const LocalBackendScreen({super.key});

  @override
  State<LocalBackendScreen> createState() => _LocalBackendScreenState();
}

class _LocalBackendScreenState extends State<LocalBackendScreen> {
  final session = LocalBackendSession();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  bool _busy = false;
  bool _register = false;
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
    final variants = await CatalogRepository(session.client).variants();
    if (!mounted) return;
    setState(() {
      session.user = account.data ?? session.user;
      _variants = variants;
    });
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    session.client.close(force: true);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = session.user;
    return Scaffold(
      appBar: AppBar(title: const Text('Local backend workspace')),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const Text('Debug only · USB loopback · Verified test accounts only'),
          const SizedBox(height: 16),
          OutlinedButton(onPressed: _busy ? null : () => _run(_health),
            child: const Text('Check backend health')),
          if (_busy) const LinearProgressIndicator(),
          if (_message != null) Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Text(_message!),
          ),
          if (user == null) ...[
            Text(_register ? 'Register test student' : 'Sign in to local backend',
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
                      _message = 'Account created. Ask the backend developer to complete test-account verification.';
                    });
                  }
                } else {
                  await session.login(_email.text, _password.text);
                  await _load();
                }
                _password.clear();
              }),
              child: Text(_register ? 'Register' : 'Sign in'),
            ),
            TextButton(onPressed: _busy ? null : () => setState(() => _register = !_register),
              child: Text(_register ? 'Return to login' : 'Create test account')),
            TextButton(onPressed: _busy ? null : () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const RecoveryScreen())),
              child: const Text('Forgot password?')),
          ] else ...[
            Text('Welcome, ${user['displayName'] ?? 'Student'}',
              style: Theme.of(context).textTheme.headlineSmall),
            Text('${user['email'] ?? ''}'),
            const SizedBox(height: 16),
            FilledButton(onPressed: _busy ? null : () => _run(_load),
              child: const Text('Reload published examinations')),
            if (_variants.isEmpty) const Text('No published variants loaded.'),
            for (final variant in _variants)
              Card(child: ListTile(
                title: Text('${variant['name']}'),
                subtitle: Text('${variant['syllabusEdition']}'),
                onTap: _busy ? null : () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => LivePracticeScreen(
                    session: session, variant: variant,
                  )),
                ),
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
