import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/learning_state.dart';
import '../../exams/domain/exam.dart';
import '../../exams/domain/exam_content.dart';
import 'lesson_screen.dart';

/// Study is independent of enrollment. Instructor courses have their own
/// destination inside this workspace, not in the primary navigation.
class CoursesScreen extends StatefulWidget {
  const CoursesScreen({super.key, required this.exam});
  final Exam exam;

  @override
  State<CoursesScreen> createState() => _CoursesScreenState();
}

class _CoursesScreenState extends State<CoursesScreen> {
  String _query = '';

  void _openCourses() {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => _InstructorCourses(exam: widget.exam),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subjects = examSubjects(widget.exam);
    final filtered = subjects.where((s) => s.toLowerCase().contains(_query.toLowerCase())).toList();
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        Text('Learn the concepts', style: theme.textTheme.headlineMedium),
        const SizedBox(height: 6),
        Text('${widget.exam.label} · ${subjects.length} subjects'),
        const SizedBox(height: 20),
        TextField(
          onChanged: (value) => setState(() => _query = value.trim()),
          decoration: const InputDecoration(
            hintText: 'Find a subject',
            prefixIcon: Icon(Icons.search),
          ),
        ),
        const SizedBox(height: 24),
        Text('Your subjects', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        if (filtered.isEmpty)
          const LearningState(icon: Icons.search, title: 'No matching subjects', message: 'Try a different search.'),
        for (final subject in filtered)
          Card(child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            leading: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: theme.colorScheme.secondary.withValues(alpha: .12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(Icons.menu_book_outlined, color: theme.colorScheme.secondary),
            ),
            title: Text(subject, style: theme.textTheme.titleMedium),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => StudyGuideScreen(subject: subject),
            )),
          )),
        const SizedBox(height: 16),
        Text('Instructor courses', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        Card(child: ListTile(
          contentPadding: const EdgeInsets.all(16),
          leading: Icon(Icons.school_outlined, color: theme.colorScheme.primary),
          title: const Text('Explore courses'),
          subtitle: const Text('Free enrollment and guided lessons'),
          trailing: const Icon(Icons.chevron_right),
          onTap: _openCourses,
        )),
      ],
    );
  }
}

class _InstructorCourses extends StatelessWidget {
  const _InstructorCourses({required this.exam});
  final Exam exam;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text('${exam.label} courses'),
          bottom: const TabBar(tabs: [Tab(text: 'Explore'), Tab(text: 'My learning')]),
        ),
        body: const SafeArea(child: TabBarView(children: [
          Center(child: LearningState(
            icon: Icons.school_outlined,
            title: 'New courses coming soon',
            message: 'Discover instructor-led lessons when they are published.',
          )),
          Center(child: LearningState(
            icon: Icons.bookmark_border,
            title: 'Your learning starts here',
            message: 'Enrolled courses and lesson progress will appear here.',
          )),
        ])),
      ),
    );
  }
}
