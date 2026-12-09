import 'package:material_ui/material_ui.dart';

class StudyPanel extends StatelessWidget {
  const StudyPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
  });

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
      ),
      clipBehavior: Clip.antiAlias,
      child: Padding(padding: padding, child: child),
    );
  }
}

/// Decorative reference-design hero. All data and actions are supplied by callers.
class StudyHero extends StatelessWidget {
  const StudyHero({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final heroColors = theme.colorScheme.copyWith(
      primary: const Color(0xFFD1F879),
      onPrimary: const Color(0xFF123F31),
      onSurface: Colors.white,
      onSurfaceVariant: const Color(0xFFD3E8DA),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: ColoredBox(
        color: const Color(0xFF123F31),
        child: Stack(children: [
          const Positioned(right: -24, top: 16, child: DecoratedBox(
            decoration: BoxDecoration(color: Color(0xFF245F49), shape: BoxShape.circle),
            child: SizedBox(width: 110, height: 110),
          )),
          const Positioned(right: 12, top: 46, child: DecoratedBox(
            decoration: BoxDecoration(color: Color(0xFFD1F879), shape: BoxShape.circle),
            child: SizedBox(width: 48, height: 48),
          )),
          Theme(
            data: theme.copyWith(colorScheme: heroColors,
              textTheme: theme.textTheme.apply(bodyColor: Colors.white, displayColor: Colors.white)),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 78, 16),
              child: DefaultTextStyle.merge(style: const TextStyle(color: Colors.white), child: child),
            ),
          ),
        ]),
      ),
    );
  }
}

class StudyActionLabel extends StatelessWidget {
  const StudyActionLabel(this.label, {super.key});
  final String label;
  @override
  Widget build(BuildContext context) => Row(children: [
    Expanded(child: Text(label)),
    const SizedBox(width: 8),
    const Icon(Icons.arrow_forward, size: 18),
  ]);
}
