import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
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
    expect(find.text('Your learning journey'), findsOneWidget);
    await tester.ensureVisible(find.text('Start studying'));
    await tester.tap(find.text('Start studying'));
    await tester.pumpAndSettle();
    expect(find.text('Learn the concepts'), findsOneWidget);
    expect(find.text('Your subjects'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Courses'));
    await tester.pumpAndSettle();
    expect(find.text('Available courses'), findsOneWidget);
    await tester.tap(find.text('My courses'));
    await tester.pumpAndSettle();
    expect(find.text('No enrolled courses'), findsOneWidget);
    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('My Examination'));
    await tester.tap(find.text('My Examination'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('MDCAT'));
    await tester.tap(find.text('MDCAT'));
    await tester.pumpAndSettle();
    expect(find.text('MDCAT'), findsOneWidget);
    expect(find.text('NSCT'), findsNothing);
  });
}
