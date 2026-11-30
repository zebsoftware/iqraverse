import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:iqraverse/app/app.dart';

void main() {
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
