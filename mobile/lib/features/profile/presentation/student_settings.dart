import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/theme_provider.dart';
import '../../../core/widgets/study_panel.dart';

class StudentSettings extends ConsumerWidget {
  const StudentSettings({
    super.key,
    required this.name,
    required this.email,
    this.exam,
    this.onSwitchExam,
    this.onEditProfile,
    this.onRequestReset,
    this.onSignOut,
  });

  final String name;
  final String email;
  final String? exam;
  final VoidCallback? onSwitchExam;
  final VoidCallback? onEditProfile;
  final VoidCallback? onRequestReset;
  final VoidCallback? onSignOut;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final mode = ref.watch(themeModeProvider);
    final reading = ref.watch(readingSizeProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Profile', style: theme.textTheme.headlineMedium),
        const SizedBox(height: 6),
        const Text('Manage your student workspace.'),
        const SizedBox(height: 16),
        StudyPanel(
          child: Row(
            children: [
              CircleAvatar(
                radius: 27,
                backgroundColor: colors.primary,
                foregroundColor: colors.onPrimary,
                child: Text(
                  name.trim().isEmpty
                      ? '?'
                      : name.trim().characters.first.toUpperCase(),
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 22,
                  ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: theme.textTheme.titleLarge),
                    if (email.isNotEmpty)
                      Text(
                        email,
                        style: TextStyle(color: colors.onSurfaceVariant),
                      ),
                  ],
                ),
              ),
              if (onEditProfile != null)
                IconButton(
                  onPressed: onEditProfile,
                  tooltip: 'Edit profile',
                  color: colors.primary,
                  icon: const Icon(Icons.edit_outlined),
                ),
            ],
          ),
        ),
        if (exam != null)
          _SettingsSection(
            title: 'Examination',
            tiles: [
              _tile(Icons.assignment_outlined, 'Active exam', value: exam),
              if (onSwitchExam != null)
                _tile(
                  Icons.swap_horiz,
                  'Switch examination',
                  onTap: onSwitchExam,
                ),
            ],
          ),
        _SettingsSection(
          title: 'Preferences',
          tiles: [
            _tile(
              Icons.dark_mode_outlined,
              'Appearance',
              value: mode == ThemeMode.dark ? 'Dark' : 'Light',
              onTap: () async {
                final choice = await _choose(context, 'Appearance', [
                  (ThemeMode.light, 'Light'),
                  (ThemeMode.dark, 'Dark'),
                ], mode);
                if (context.mounted && choice != null) {
                  ref.read(themeModeProvider.notifier).select(choice);
                }
              },
            ),
            _tile(
              Icons.text_fields,
              'Reading text size',
              value: reading.label,
              onTap: () async {
                final choice = await _choose(context, 'Reading text size', [
                  for (final size in ReadingSize.values) (size, size.label),
                ], reading);
                if (context.mounted && choice != null) {
                  ref.read(readingSizeProvider.notifier).select(choice);
                }
              },
            ),
          ],
        ),
        _SettingsSection(
          title: 'Account',
          tiles: [
            if (onRequestReset != null)
              _tile(
                Icons.lock_outline,
                'Password and security',
                onTap: () async {
                  final confirmed = await showDialog<bool>(
                    context: context,
                    builder: (context) => AlertDialog(
                      title: const Text('Reset your password'),
                      content: Text(
                        'Send a password reset code to $email? You can use the code from Forgot password on the sign-in screen.',
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: const Text('Cancel'),
                        ),
                        FilledButton(
                          onPressed: () => Navigator.pop(context, true),
                          child: const Text('Send code'),
                        ),
                      ],
                    ),
                  );
                  if (context.mounted && confirmed == true) {
                    onRequestReset?.call();
                  }
                },
              ),
            _tile(
              Icons.shield_outlined,
              'Privacy',
              onTap: () => _info(
                context,
                'Privacy',
                'IqraVerse stores your sign-in session securely on this device. The server stores submitted answers and results. Secure tests report eligible app switches to the server.',
              ),
            ),
            _tile(
              Icons.help_outline,
              'Help and support',
              onTap: () => _info(
                context,
                'Help and support',
                'Use Examination to switch your active exam. If your connection drops during a secure test, return to the test and retry synchronization before continuing. For account or course access, contact your course administrator.',
              ),
            ),
          ],
        ),
        if (onSignOut != null) ...[
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: onSignOut,
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
            style: OutlinedButton.styleFrom(
              foregroundColor: colors.error,
              side: BorderSide(color: colors.error),
              minimumSize: const Size.fromHeight(50),
            ),
          ),
        ],
      ],
    );
  }

  Widget _tile(
    IconData icon,
    String label, {
    String? value,
    VoidCallback? onTap,
  }) {
    return ListTile(
      leading: Icon(icon),
      title: Text(label),
      onTap: onTap,
      trailing: value == null && onTap == null
          ? null
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (value != null) Text(value),
                if (onTap != null) const Icon(Icons.chevron_right),
              ],
            ),
    );
  }

  Future<T?> _choose<T>(
    BuildContext context,
    String title,
    List<(T, String)> choices,
    T current,
  ) {
    return showModalBottomSheet<T>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(title, style: Theme.of(context).textTheme.titleLarge),
            ),
            for (final (value, label) in choices)
              ListTile(
                title: Text(label),
                selected: value == current,
                trailing: value == current ? const Icon(Icons.check) : null,
                onTap: () => Navigator.pop(context, value),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _info(BuildContext context, String title, String message) {
    return showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }
}

class _SettingsSection extends StatelessWidget {
  const _SettingsSection({required this.title, required this.tiles});
  final String title;
  final List<Widget> tiles;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 20),
        Text(
          title.toUpperCase(),
          style: theme.textTheme.labelLarge?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
            letterSpacing: .8,
          ),
        ),
        const SizedBox(height: 8),
        StudyPanel(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              for (var i = 0; i < tiles.length; i++) ...[
                if (i > 0) Divider(height: 1, color: theme.colorScheme.outline),
                tiles[i],
              ],
            ],
          ),
        ),
      ],
    );
  }
}
