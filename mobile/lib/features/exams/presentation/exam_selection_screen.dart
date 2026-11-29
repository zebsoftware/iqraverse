import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../application/exam_provider.dart';
import '../domain/exam.dart';
import '../../../core/theme/app_colors.dart';

class ExamSelectionScreen extends ConsumerWidget {
  const ExamSelectionScreen({super.key, required this.onSelected});

  final VoidCallback onSelected;

  Color _color(Exam exam) => switch (exam) {
    Exam.nsct => AppColors.nsct,
    Exam.mdcat => AppColors.mdcat,
    Exam.nat => AppColors.nat,
    Exam.ielts => AppColors.ielts,
  };

  IconData _icon(Exam exam) => switch (exam) {
    Exam.nsct => Icons.code,
    Exam.mdcat => Icons.medical_services_outlined,
    Exam.nat => Icons.calculate_outlined,
    Exam.ielts => Icons.language,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Choose your examination')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Make your learning personal',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text('You can change your examination later in Profile.'),
          const SizedBox(height: 24),
          for (final exam in Exam.values)
            Card(
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                leading: Container(
                  width: 52, height: 52,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(16),
                    color: _color(exam).withValues(alpha: .13),
                  ),
                  child: Icon(_icon(exam), color: _color(exam)),
                ),
                title: Text(exam.label, style: Theme.of(context).textTheme.titleMedium),
                subtitle: Text(exam.description),
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  ref.read(activeExamProvider.notifier).select(exam);
                  onSelected();
                },
              ),
            ),
        ],
      ),
    );
  }
}
