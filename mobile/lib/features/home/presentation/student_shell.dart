import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../analytics/application/practice_history.dart';
import '../../analytics/presentation/analytics_screen.dart';
import '../../courses/presentation/courses_screen.dart';
import '../../courses/presentation/study_screen.dart';
import '../../exams/application/exam_provider.dart';
import '../../exams/domain/exam.dart';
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
  static const _titles = ['Home', 'Tests', 'Practice', 'Courses', 'Profile'];

  final _tabHistory = <int>[];
  DateTime? _lastBack;

  void _open(int index) {
    if (index == _index) return;
    setState(() { _tabHistory.add(_index); _index = index; _lastBack = null; });
  }

  void _back() {
    if (_tabHistory.isNotEmpty || _index != 0) {
      setState(() { _index = _tabHistory.isEmpty ? 0 : _tabHistory.removeLast(); _lastBack = null; });
      return;
    }
    final now = DateTime.now();
    if (_lastBack != null && now.difference(_lastBack!) < const Duration(seconds: 2)) {
      SystemNavigator.pop();
      return;
    }
    _lastBack = now;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Press back again to exit'), duration: Duration(seconds: 2)));
  }

  void _study(Exam exam) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
      appBar: AppBar(title: const Text('Study syllabus')),
      body: SafeArea(child: StudyScreen(exam: exam)),
    )));
  }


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
              child: Text('Active workspace · ${exam.label}', style: theme.textTheme.labelLarge?.copyWith(color: colors.secondary)),
            ),
          ),
          const SizedBox(height: 14),
          Text('Ready to learn?', style: theme.textTheme.headlineMedium),
          const SizedBox(height: 6),
          const Text('Make every study session count.'),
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
                Expanded(child: Text('Build a strong foundation', style: theme.textTheme.titleLarge)),
                Icon(Icons.auto_stories_rounded, size: 42, color: colors.primary),
              ]),
              const SizedBox(height: 8),
              const Text('Explore concepts at your own pace.'),
              const SizedBox(height: 18),
              FilledButton(onPressed: () => _study(exam), child: const Text('Explore syllabus')),
            ]),
          ),
          const SizedBox(height: 24),
          Text('Quick actions', style: theme.textTheme.titleLarge),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _QuickAction(icon: Icons.menu_book_outlined, title: 'Study syllabus', subtitle: 'Browse topics', onTap: () => _study(exam))),
            const SizedBox(width: 12),
            Expanded(child: _QuickAction(icon: Icons.quiz_outlined, title: 'Build my quiz', subtitle: 'Custom practice', onTap: () => _open(2))),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: _QuickAction(icon: Icons.shield_outlined, title: 'Mock examination', subtitle: 'Fixed pattern · Secure', onTap: () => _open(1))),
            const SizedBox(width: 12),
            Expanded(child: _QuickAction(icon: Icons.insights_outlined, title: 'My progress', subtitle: 'View analytics', onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AnalyticsScreen(exam: exam))))),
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
      MockScreen(key: ValueKey('mock-${exam.name}'), exam: exam),
      PracticeScreen(key: ValueKey('practice-${exam.name}'), exam: exam),
      CoursesScreen(key: ValueKey('courses-${exam.name}'), exam: exam),
      ProfileScreen(exam: exam, onChangeExam: widget.onChangeExam, onExit: () {
        ref.read(historyProvider.notifier).clear();
        context.go('/');
      }),
    ];
    return PopScope(canPop: false, onPopInvokedWithResult: (didPop, result) { if (!didPop) _back(); }, child: Scaffold(
      appBar: AppBar(
        title: _index == 0
          ? Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.auto_stories_rounded, color: colors.primary, size: 28),
              const SizedBox(width: 10),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text.rich(TextSpan(text: 'Iqra', children: [TextSpan(text: 'Verse', style: TextStyle(color: colors.primary))]), style: theme.textTheme.titleLarge),
                Text('LEARN · PRACTICE · ACHIEVE', style: theme.textTheme.labelSmall?.copyWith(letterSpacing: 1.1)),
              ]),
            ])
          : Text(_titles[_index]),
      ),
      body: SafeArea(child: IndexedStack(index: _index, children: pages)),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _open,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.timer_outlined), selectedIcon: Icon(Icons.timer), label: 'Tests'),
          NavigationDestination(icon: Icon(Icons.quiz_outlined), label: 'Practice'),
          NavigationDestination(icon: Icon(Icons.school_outlined), label: 'Courses'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    ));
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
