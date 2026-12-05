import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:iqraverse/app/app.dart';
import 'package:iqraverse/core/network/local_backend_session.dart';
import 'package:iqraverse/features/courses/presentation/topic_learning_screen.dart';

void main() {
  test('Catalog cache expires, isolates keys and clears', () {
    var now = DateTime.utc(2026);
    final cache = CatalogMemoryCache(clock: () => now);
    cache.put('student-a:syllabus-v1', [{'name': 'Programming'}]);
    expect(cache.read('student-a:syllabus-v1')?.single['name'], 'Programming');
    expect(cache.read('student-b:syllabus-v1'), isNull);
    expect(cache.read('student-a:syllabus-v2'), isNull);
    now = now.add(const Duration(minutes: 5));
    expect(cache.read('student-a:syllabus-v1'), isNull);
    cache.put('new', []);
    cache.clear();
    expect(cache.read('new'), isNull);
  });
  test('Catalog cache bounds entries and retains recently used metadata', () {
    final cache = CatalogMemoryCache();
    for (var i = 0; i < 8; i++) {
      cache.put('$i', []);
    }
    expect(cache.read('0'), isNotNull);
    cache.put('8', []);
    expect(cache.read('1'), isNull);
    expect(cache.read('0'), isNotNull);
  });
  test('Lesson parser preserves blank lines within fenced code', () {
    final blocks = splitLessonBlocks('## Heading\n\n```dart\nint x = 1;\n\nprint(x);\n```\n\nSummary');
    expect(blocks.length, 3);
    expect(blocks[1], contains('1;\n\nprint'));
  });

  testWidgets('Student can choose and switch examination', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(child: IqraVerseApp()),
    );
    await tester.pumpAndSettle();
    expect(find.text('IqraVerse'), findsOneWidget);
    await tester.ensureVisible(find.text('Continue as guest'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue as guest'));
    await tester.pumpAndSettle();
    expect(find.text('NSCT'), findsOneWidget);
    expect(find.text('MDCAT'), findsOneWidget);
    expect(find.text('NAT-IE'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('IELTS'), 150);
    expect(find.text('IELTS'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('NSCT'), -150);
    await tester.tap(find.text('NSCT'));
    await tester.pumpAndSettle();
    expect(find.text('Ready to learn?'), findsOneWidget);
    await tester.ensureVisible(find.text('Explore syllabus'));
    await tester.tap(find.text('Explore syllabus'));
    await tester.pumpAndSettle();
    expect(find.text('Learn the concepts'), findsOneWidget);
    expect(find.text('Your subjects'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(NavigationDestination, 'Test'));
    await tester.pumpAndSettle();
    expect(find.text('Before you begin'), findsOneWidget);
    await tester.tap(find.widgetWithText(NavigationDestination, 'Courses'));
    await tester.pumpAndSettle();
    expect(find.text('Available courses'), findsOneWidget);
    await tester.tap(find.text('My courses'));
    await tester.pumpAndSettle();
    expect(find.text('No enrolled courses'), findsOneWidget);
    await tester.tap(find.widgetWithText(NavigationDestination, 'Profile'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('My Examination'));
    await tester.tap(find.text('My Examination'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('MDCAT'));
    await tester.tap(find.text('MDCAT'));
    await tester.pumpAndSettle();
    expect(find.text('Active workspace · MDCAT'), findsOneWidget);
    expect(find.text('Active workspace · NSCT'), findsNothing);
  });
}
