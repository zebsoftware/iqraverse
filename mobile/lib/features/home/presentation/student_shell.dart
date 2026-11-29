import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../analytics/application/practice_history.dart';
import '../../analytics/presentation/analytics_screen.dart';
import '../../courses/presentation/courses_screen.dart';
import '../../courses/presentation/study_screen.dart';
import '../../exams/application/exam_provider.dart';
import '../../mock_tests/presentation/mock_screen.dart';
import '../../practice/presentation/practice_screen.dart';
import '../../profile/presentation/profile_screen.dart';

class StudentShell extends ConsumerStatefulWidget {
  const StudentShell({super.key, required this.onChangeExam});
  final VoidCallback onChangeExam;

  @override
  ConsumerState<StudentShell> createState() => _StudentShellState();
}

class _StudentShellState extends ConsumerState<StudentShell> {
  int _index = 0;
  static const _titles = ['Home', 'Courses', 'Practice', 'Mock Tests', 'Profile'];

  void _open(int index) => setState(() => _index = index);

  @override
  Widget build(BuildContext context) {
    final exam = ref.watch(activeExamProvider);
    if (exam == null) {
      return const Scaffold(body: Center(child: Text('Choose an examination')));
    }
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final records = ref.watch(historyProvider).where((r) => r.exam == exam).toList();
    final total = records.fold<int>(0, (sum, r) => sum + r.total);
    final hits = records.fold<int>(0, (sum, r) => sum + r.correct);
    final pages = [
      ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: colors.secondary.withValues(alpha: .12),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(exam.label, style: theme.textTheme.labelLarge?.copyWith(color: colors.secondary)),
            ),
          ),
          const SizedBox(height: 14),
          Text('Your learning journey', style: theme.textTheme.headlineMedium),
          const SizedBox(height: 6),
          const Text('Small steps. Greater possibilities.'),
          const SizedBox(height: 24),
          Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(24),
              gradient: LinearGradient(colors: [
                colors.primary.withValues(alpha: .22),
                colors.secondary.withValues(alpha: .08),
              ]),
              border: Border.all(color: colors.primary.withValues(alpha: .20)),
            ),
            padding: const EdgeInsets.all(22),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text('Ready to learn?', style: theme.textTheme.titleLarge)),
                Icon(Icons.auto_stories_rounded, size: 42, color: colors.primary),
              ]),
              const SizedBox(height: 8),
              const Text('Explore concepts at your own pace.'),
              const SizedBox(height: 18),
              FilledButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(appBar: AppBar(title: const Text('Study')), body: SafeArea(child: StudyScreen(exam: exam))))), child: const Text('Start studying')),
            ]),
          ),
          const SizedBox(height: 24),
          Text('Quick actions', style: theme.textTheme.titleLarge),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _QuickAction(icon: Icons.quiz_outlined, title: 'Practice', subtitle: 'Build accuracy', onTap: () => _open(2))),
            const SizedBox(width: 12),
            Expanded(child: _QuickAction(icon: Icons.timer_outlined, title: 'Mock tests', subtitle: 'Test readiness', onTap: () => _open(3))),
          ]),
          const SizedBox(height: 20),
          Row(children: [
            Expanded(child: Text('Your progress', style: theme.textTheme.titleLarge)),
            TextButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AnalyticsScreen(exam: exam))), child: const Text('View all')),
          ]),
          Card(child: Padding(
            padding: const EdgeInsets.all(18),
            child: Row(children: [
              Expanded(child: _Metric(label: 'Sessions', value: '${records.length}')),
              Expanded(child: _Metric(label: 'Questions', value: '$total')),
              Expanded(child: _Metric(label: 'Accuracy', value: total == 0 ? '—' : '${(hits * 100 / total).round()}%')),
            ]),
          )),
        ],
      ),
      CoursesScreen(key: ValueKey(exam), exam: exam),
      PracticeScreen(key: ValueKey(exam), exam: exam),
      MockScreen(exam: exam),
      ProfileScreen(exam: exam, onChangeExam: widget.onChangeExam, onExit: () {
        ref.read(historyProvider.notifier).clear();
        context.go('/');
      }),
    ];
    return Scaffold(
      appBar: AppBar(
        title: _index == 0
          ? Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.auto_stories_rounded, color: colors.primary, size: 28),
              const SizedBox(width: 10),
              Text('IqraVerse', style: theme.textTheme.titleLarge),
            ])
          : Text(_index == 1 ? 'IqraVerse' : _titles[_index]),
      ),
      body: SafeArea(child: IndexedStack(index: _index, children: pages)),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _open,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.menu_book_outlined), selectedIcon: Icon(Icons.menu_book), label: 'Courses'),
          NavigationDestination(icon: Icon(Icons.quiz_outlined), label: 'Practice'),
          NavigationDestination(icon: Icon(Icons.timer_outlined), label: 'Mock Tests'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({required this.icon, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(child: InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 28, color: theme.colorScheme.primary),
          const SizedBox(height: 16),
          Text(title, style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          Text(subtitle, style: theme.textTheme.bodySmall),
        ]),
      ),
    ));
  }
}

class _Metric extends StatelessWidget {
  const _Metric({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Text(value, style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 4),
      Text(label, style: Theme.of(context).textTheme.bodySmall),
    ],
  );
}
