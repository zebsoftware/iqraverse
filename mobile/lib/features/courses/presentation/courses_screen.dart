import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/learning_state.dart';
import '../../exams/domain/exam.dart';

/// Published and enrolled course lists are deliberately empty until the
/// course service is connected. No fabricated enrollments or instructors.
class CoursesScreen extends StatefulWidget {
  const CoursesScreen({super.key, required this.exam});
  final Exam exam;

  @override
  State<CoursesScreen> createState() => _CoursesScreenState();
}

class _CoursesScreenState extends State<CoursesScreen> {
  bool _mine = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        Text('Courses', style: theme.textTheme.headlineMedium),
        const SizedBox(height: 6),
        Text(widget.exam.label, style: theme.textTheme.labelLarge),
        const SizedBox(height: 24),
        Row(children: [
          Expanded(child: ChoiceChip(
            label: const Text('Available courses'),
            selected: !_mine,
            onSelected: (_) => setState(() => _mine = false),
          )),
          const SizedBox(width: 8),
          Expanded(child: ChoiceChip(
            label: const Text('My courses'),
            selected: _mine,
            onSelected: (_) => setState(() => _mine = true),
          )),
        ]),
        const SizedBox(height: 28),
        Card(child: _mine
          ? LearningState(
              icon: Icons.bookmark_border,
              title: 'No enrolled courses',
              message: 'Your courses and lesson progress will appear here.',
              action: FilledButton(
                onPressed: () => setState(() => _mine = false),
                child: const Text('Browse courses'),
              ),
            )
          : const LearningState(
              icon: Icons.school_outlined,
              title: 'No courses available yet',
              message: 'Published courses will appear here.',
            )),
      ],
    );
  }
}
