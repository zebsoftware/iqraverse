import 'package:material_ui/material_ui.dart';
import '../../../core/network/api_client.dart';

import '../domain/auth_validation.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.register});

  final bool register;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  bool _obscurePassword = true;
  bool _checking = false;
  String? _healthMessage;
  Future<void> _checkHostedHealth() async {
    setState(() { _checking = true; _healthMessage = null; });
    final client = createApiClient(const String.fromEnvironment('IQRA_HOSTED_API', defaultValue: 'https://iqraverse-production-c4667bc0.up.railway.app/api/v1/'));
    try {
      final response = await client.get<Map<String, dynamic>>('health');
      if (mounted) setState(() => _healthMessage = response.data?['status'] == 'ok' ? 'Railway backend and database reachable. Student APIs are not released yet.' : 'Unexpected health response.');
    } catch (_) {
      if (mounted) setState(() => _healthMessage = 'Hosted backend is currently unreachable. Offline preview remains available.');
    } finally {
      client.close();
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final register = widget.register;
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Icon(
                      Icons.auto_stories_rounded,
                      size: 56,
                      color: theme.colorScheme.primary,
                    ),
                    const SizedBox(height: 24),
                    Text(
                      register ? 'Create student account' : 'Welcome back',
                      style: theme.textTheme.headlineMedium,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      register
                          ? 'Begin your learning journey.'
                          : 'Sign in to your IqraVerse account.',
                    ),

                    const SizedBox(height: 16),
                    const Text('Railway cloud backend · Health check available. Student registration and login are not released yet.'),
                    OutlinedButton(onPressed: _checking ? null : _checkHostedHealth, child: const Text('Check hosted backend')),
                    if (_checking)
                      const Center(
                        child: SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            semanticsLabel: 'Checking hosted backend',
                          ),
                        ),
                      ),
                    if (_healthMessage != null) Text(_healthMessage!),
                    const SizedBox(height: 24),
                    if (register) ...[
                      TextFormField(
                        decoration: const InputDecoration(
                          labelText: 'Full name',
                          prefixIcon: Icon(Icons.person_outline),
                          border: OutlineInputBorder(),
                        ),
                        textCapitalization: TextCapitalization.words,
                        textInputAction: TextInputAction.next,
                        validator: AuthValidation.displayName,
                      ),
                      const SizedBox(height: 16),
                    ],
                    TextFormField(
                      decoration: const InputDecoration(
                        labelText: 'Email address',
                        prefixIcon: Icon(Icons.mail_outline),
                        border: OutlineInputBorder(),
                      ),
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autocorrect: false,
                      validator: AuthValidation.email,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      obscureText: _obscurePassword,
                      autocorrect: false,
                      enableSuggestions: false,
                      textInputAction: TextInputAction.done,
                      decoration: InputDecoration(
                        labelText: 'Password',
                        prefixIcon: const Icon(Icons.lock_outline),
                        border: const OutlineInputBorder(),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword
                              ? 'Show password'
                              : 'Hide password',
                          onPressed: () => setState(
                            () => _obscurePassword = !_obscurePassword,
                          ),
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                          ),
                        ),
                      ),
                      validator: AuthValidation.password,
                      
                    ),
                    if (!register)
                      TextButton(
                        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RecoveryScreen())),
                        child: const Text('Forgot password?'),
                      ),
                    if (!register)
                      TextButton(
                        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                          builder: (_) => const VerificationScreen(),
                        )),
                        child: const Text('Verify your email'),
                      ),
                    const SizedBox(height: 24),
                    FilledButton(
                      onPressed: null,
                      child: Text(register ? 'Create account' : 'Sign in'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class RecoveryScreen extends StatefulWidget {
  const RecoveryScreen({super.key});

  @override
  State<RecoveryScreen> createState() => _RecoveryScreenState();
}

class _RecoveryScreenState extends State<RecoveryScreen> {
  final _key = GlobalKey<FormState>();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Password recovery')),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text('Reset your password', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 12),
          const Text('Enter the email associated with your account.'),
          const SizedBox(height: 24),
          Form(key: _key, child: TextFormField(
            decoration: const InputDecoration(labelText: 'Email', border: OutlineInputBorder()),
            keyboardType: TextInputType.emailAddress,
            validator: AuthValidation.email,
          )),
          const SizedBox(height: 16),
          FilledButton(onPressed: () {
            if (_key.currentState?.validate() ?? false) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Password recovery is temporarily unavailable.')));
            }
          }, child: const Text('Request reset')),
        ],
      )),
    );
  }
}

class VerificationScreen extends StatefulWidget {
  const VerificationScreen({super.key});

  @override
  State<VerificationScreen> createState() => _VerificationScreenState();
}

class _VerificationScreenState extends State<VerificationScreen> {
  final _key = GlobalKey<FormState>();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Icon(Icons.mark_email_read_outlined, size: 64, color: theme.colorScheme.primary),
          const SizedBox(height: 24),
          Text('Verify your email', style: theme.textTheme.headlineMedium),
          const SizedBox(height: 8),
          const Text('Use the email address associated with your student account.'),
          const SizedBox(height: 24),
          Form(key: _key, child: TextFormField(
            decoration: const InputDecoration(labelText: 'Email address', prefixIcon: Icon(Icons.mail_outline)),
            keyboardType: TextInputType.emailAddress,
            validator: AuthValidation.email,
          )),
          const SizedBox(height: 20),
          FilledButton(onPressed: () {
            if (_key.currentState?.validate() ?? false) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Email verification is currently unavailable.')));
            }
          }, child: const Text('Request verification')),
        ],
      )),
    );
  }
}
