import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../auth/presentation/local_backend_screen.dart';

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key, required this.onContinue, required this.onLogin, required this.onRegister});
  final VoidCallback onContinue;
  final VoidCallback onLogin;
  final VoidCallback onRegister;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accent = theme.colorScheme.primary;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(children: [
                    Icon(Icons.auto_stories_rounded, color: accent),
                    const SizedBox(width: 10),
                    Text('IqraVerse', style: theme.textTheme.titleLarge),
                  ]),
                  const SizedBox(height: 32),
                  Container(
                    height: 210,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(32),
                      gradient: LinearGradient(colors: [accent.withValues(alpha: .24), theme.colorScheme.secondary.withValues(alpha: .12)]),
                    ),
                    child: Stack(alignment: Alignment.center, children: [
                      for (final size in [190.0, 148.0, 106.0])
                        Container(width: size, height: size, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: accent.withValues(alpha: .22)))),
                      Icon(Icons.auto_stories_rounded, size: 76, color: accent),
                      Positioned(top: 28, right: 48, child: Icon(Icons.auto_awesome, color: accent, size: 30)),
                      Positioned(bottom: 30, left: 50, child: Icon(Icons.star_outline, color: theme.colorScheme.secondary, size: 28)),
                    ]),
                  ),
                  const SizedBox(height: 30),
                  Text('Your learning\nuniverse.', style: theme.textTheme.headlineMedium?.copyWith(fontSize: 38, height: 1.1)),
                  const SizedBox(height: 14),
                  Text('Prepare with purpose. Build confidence, one question at a time.', style: theme.textTheme.bodyLarge),
                  const SizedBox(height: 32),
                  FilledButton(onPressed: onRegister, child: const Text('Get started')),
                  const SizedBox(height: 12),
                  OutlinedButton(onPressed: onLogin, child: const Text('Sign in')),
                  if (!LocalBackendSession.production)
                    TextButton(onPressed: onContinue, child: const Text('Continue as guest')),
                  if (LocalBackendSession.enabled && !LocalBackendSession.production && !LocalBackendSession.staging)
                    TextButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const LocalBackendScreen())), child: const Text('Local backend')),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
