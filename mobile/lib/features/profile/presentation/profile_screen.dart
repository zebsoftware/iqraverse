import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/theme_provider.dart';
import '../application/guest_profile.dart';
import '../../analytics/presentation/analytics_screen.dart';
import '../../exams/domain/exam.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key, required this.exam, required this.onChangeExam, required this.onExit});
  final Exam exam;
  final VoidCallback onChangeExam;
  final VoidCallback onExit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const CircleAvatar(radius: 36, child: Icon(Icons.person_outline, size: 36)),
        const SizedBox(height: 12),
        Text(ref.watch(guestNameProvider), textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
        const Text('Not signed in', textAlign: TextAlign.center),
        const SizedBox(height: 24),
        ListTile(
          leading: const Icon(Icons.school_outlined),
          title: const Text('My Examination'),
          subtitle: Text('${exam.label} · Change examination'),
          trailing: const Icon(Icons.chevron_right),
          onTap: onChangeExam,
        ),
        ListTile(
          leading: const Icon(Icons.insights),
          title: const Text('Performance and history'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
            builder: (_) => AnalyticsScreen(exam: exam),
          )),
        ),
        const Divider(),
        const Text('Appearance'),
        Wrap(
          spacing: 8,
          children: [
            for (final option in ThemeMode.values)
              ChoiceChip(
                label: Text(option.name),
                selected: mode == option,
                onSelected: (_) => ref.read(themeModeProvider.notifier).select(option),
              ),
          ],
        ),
        const SizedBox(height: 8),
        const Text('Choose your preferred appearance.'),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.edit_outlined),
          title: const Text('Edit display name'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () async {
            final name = await showDialog<String>(
              context: context,
              builder: (_) => _NameDialog(initial: ref.read(guestNameProvider)),
            );
            if (context.mounted && name != null) {
              ref.read(guestNameProvider.notifier).rename(name);
            }
          },
        ),
        const ListTile(
          leading: Icon(Icons.info_outline),
          title: Text('About IqraVerse'),
          subtitle: Text('Your learning companion'),
        ),
        OutlinedButton(onPressed: onExit, child: const Text('Sign in or create account')),
      ],
    );
  }
}

class _NameDialog extends StatefulWidget {
  const _NameDialog({required this.initial});
  final String initial;

  @override
  State<_NameDialog> createState() => _NameDialogState();
}

class _NameDialogState extends State<_NameDialog> {
  late final _controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Display name'),
    content: TextField(controller: _controller, maxLength: 60, decoration: const InputDecoration(labelText: 'Your name')),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
      FilledButton(onPressed: () {
        if (_controller.text.trim().isNotEmpty) {
          Navigator.pop(context, _controller.text.trim());
        }
      }, child: const Text('Save')),
    ],
  );
}
