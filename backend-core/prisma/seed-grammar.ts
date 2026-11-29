import { Prisma, PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";
import { grammarBooks } from "./data/grammar";

type GrammarExerciseSeed = {
  id?: string;
  order?: number;
  question: string;
  type: string;
  options?: Prisma.InputJsonValue | null;
  answer?: string;
  items?: Array<{
    label?: string;
    answer?: string;
  }>;
};

type GrammarUnitSeed = {
  title: string;
  order: number;
  exercises?: GrammarExerciseSeed[];
};

type GrammarBookSeed = {
  slug: string;
  name: string;
  author: string;
  level: string;
  imageUrl: string;
  color: string;
  unitCount: number;
  units: GrammarUnitSeed[];
};

type IntermediateGrammarData = {
  units: GrammarUnitSeed[];
  content: Record<
    string,
    {
      theory?: string;
      exercises?: GrammarExerciseSeed[];
    }
  >;
};

type GrammarExerciseRow = {
  unitId: string;
  section: string;
  question: string;
  type: string;
  options: Prisma.InputJsonValue | null;
  answer: string;
  order: number;
};

const books = grammarBooks as GrammarBookSeed[];
const intermediateData = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, "data", "grammar-intermediate.json"),
    "utf-8",
  ),
) as IntermediateGrammarData;

const preparedBooks = books.map((book) => ({
  book,
  units: (book.slug === "intermediate" ? intermediateData.units : book.units).map(
    (unit) => {
      const content =
        book.slug === "intermediate"
          ? intermediateData.content[String(unit.order)]
          : undefined;

      return {
        unit,
        theoryContent: content?.theory,
        exercises: content?.exercises ?? unit.exercises ?? [],
      };
    },
  ),
}));

function buildExerciseRows(
  unitId: string,
  unit: GrammarUnitSeed,
  exercises: GrammarExerciseSeed[],
): GrammarExerciseRow[] {
  const rows: GrammarExerciseRow[] = [];

  for (const exercise of exercises) {
    const section = exercise.id || `${unit.order}.${exercise.order}`;

    if (exercise.items?.length) {
      exercise.items.forEach((item, index) => {
        rows.push({
          unitId,
          section,
          question: item.label || exercise.question,
          type: exercise.type,
          options: exercise.options || null,
          answer: item.answer || "",
          order: index,
        });
      });
      continue;
    }

    rows.push({
      unitId,
      section,
      question: exercise.question,
      type: exercise.type,
      options: exercise.options || null,
      answer: exercise.answer || "",
      order: Number.parseInt(exercise.id?.split(".")[1] ?? "", 10) || 0,
    });
  }

  return rows;
}

function exerciseKey(row: Pick<GrammarExerciseRow, "unitId" | "section" | "order">) {
  return `${row.unitId}:${row.section}:${row.order}`;
}

function sameJsonValue(
  current: Prisma.JsonValue | null,
  desired: Prisma.InputJsonValue | null,
) {
  return JSON.stringify(current) === JSON.stringify(desired);
}

async function seedGrammarContent(prisma: PrismaClient) {
  const slugs = books.map((book) => book.slug);
  const expectedUnitCount = preparedBooks.reduce(
    (total, entry) => total + entry.units.length,
    0,
  );
  const expectedExerciseCount = preparedBooks.reduce(
    (total, entry) =>
      total +
      entry.units.reduce(
        (unitTotal, unit) =>
          unitTotal +
          unit.exercises.reduce(
            (exerciseTotal, exercise) =>
              exerciseTotal +
              (exercise.items?.length ? exercise.items.length : 1),
            0,
          ),
        0,
      ),
    0,
  );

  const existingBooks = await prisma.foundationGrammarBook.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });

  if (existingBooks.length === books.length) {
    const existingUnits = await prisma.foundationGrammarUnit.findMany({
      where: { bookId: { in: existingBooks.map((book) => book.id) } },
      select: { id: true },
    });
    const existingExerciseCount = existingUnits.length
      ? await prisma.foundationGrammarExercise.count({
          where: { unitId: { in: existingUnits.map((unit) => unit.id) } },
        })
      : 0;

    if (
      existingUnits.length >= expectedUnitCount &&
      existingExerciseCount >= expectedExerciseCount
    ) {
      console.log("Grammar content is already seeded.");
      return;
    }
  }

  let seededUnits = 0;
  let seededExercises = 0;

  for (const entry of preparedBooks) {
    const { book } = entry;
    const dbBook = await prisma.foundationGrammarBook.upsert({
      where: { slug: book.slug },
      create: {
        slug: book.slug,
        name: book.name,
        author: book.author,
        level: book.level,
        imageUrl: book.imageUrl,
        color: book.color,
        unitCount: book.unitCount,
      },
      update: {
        name: book.name,
        author: book.author,
        level: book.level,
        imageUrl: book.imageUrl,
        color: book.color,
        unitCount: book.unitCount,
      },
    });

    const existingUnits = await prisma.foundationGrammarUnit.findMany({
      where: { bookId: dbBook.id },
      select: { order: true },
    });
    const existingOrders = new Set(existingUnits.map((unit) => unit.order));
    const missingUnits = entry.units.filter(
      ({ unit }) => !existingOrders.has(unit.order),
    );

    if (missingUnits.length) {
      await prisma.foundationGrammarUnit.createMany({
        data: missingUnits.map(({ unit, theoryContent }) => ({
          bookId: dbBook.id,
          title: unit.title,
          order: unit.order,
          theoryContent: theoryContent ?? null,
        })),
      });
      seededUnits += missingUnits.length;
    }

    const dbUnits = await prisma.foundationGrammarUnit.findMany({
      where: { bookId: dbBook.id },
      select: { id: true, order: true, title: true, theoryContent: true },
    });
    const unitsByOrder = new Map(dbUnits.map((unit) => [unit.order, unit]));
    const exerciseRows: GrammarExerciseRow[] = [];

    for (const { unit, theoryContent, exercises } of entry.units) {
      const dbUnit = unitsByOrder.get(unit.order);
      if (!dbUnit) {
        throw new Error(`Failed to seed grammar unit ${book.slug}:${unit.order}`);
      }

      const unitUpdate: Prisma.FoundationGrammarUnitUpdateInput = {};
      if (dbUnit.title !== unit.title) unitUpdate.title = unit.title;
      if (
        theoryContent !== undefined &&
        dbUnit.theoryContent !== theoryContent
      ) {
        unitUpdate.theoryContent = theoryContent;
      }
      if (Object.keys(unitUpdate).length) {
        await prisma.foundationGrammarUnit.update({
          where: { id: dbUnit.id },
          data: unitUpdate,
        });
      }

      exerciseRows.push(...buildExerciseRows(dbUnit.id, unit, exercises));
    }

    if (!exerciseRows.length) continue;

    const existingExercises = await prisma.foundationGrammarExercise.findMany({
      where: { unitId: { in: dbUnits.map((unit) => unit.id) } },
      select: {
        id: true,
        unitId: true,
        section: true,
        question: true,
        type: true,
        options: true,
        answer: true,
        order: true,
      },
    });
    const exercisesByKey = new Map(
      existingExercises.map((exercise) => [exerciseKey(exercise), exercise]),
    );
    const newExercises: GrammarExerciseRow[] = [];
    const handledKeys = new Set<string>();

    for (const row of exerciseRows) {
      const key = exerciseKey(row);
      if (handledKeys.has(key)) continue;
      handledKeys.add(key);

      const existing = exercisesByKey.get(key);
      if (!existing) {
        newExercises.push(row);
        continue;
      }

      if (
        existing.question !== row.question ||
        existing.type !== row.type ||
        !sameJsonValue(existing.options, row.options) ||
        existing.answer !== row.answer
      ) {
        await prisma.foundationGrammarExercise.update({
          where: { id: existing.id },
          data: {
            question: row.question,
            type: row.type,
            options: row.options ?? Prisma.DbNull,
            answer: row.answer,
            order: row.order,
          },
        });
      }
    }

    for (let offset = 0; offset < newExercises.length; offset += 500) {
      const batch = newExercises.slice(offset, offset + 500);
      await prisma.foundationGrammarExercise.createMany({
        data: batch.map((row) => ({
          ...row,
          options: row.options ?? Prisma.DbNull,
        })),
      });
      seededExercises += batch.length;
    }
  }

  console.log(
    `Seeded grammar content: ${books.length} books, ${seededUnits} new units, ${seededExercises} new exercises.`,
  );
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await seedGrammarContent(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Grammar seeding failed:", error);
  process.exitCode = 1;
});
