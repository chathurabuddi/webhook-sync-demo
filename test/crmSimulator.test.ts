import { expect, it } from 'vitest';
import { PERSON_COUNT, personAt } from '../server/simulators/crm.ts';

it('does not repeat a name until every combination has been used', () => {
  const names = Array.from({ length: PERSON_COUNT }, (_, index) => {
    const { firstName, lastName } = personAt(index);
    return `${firstName} ${lastName}`;
  });
  expect(new Set(names).size).toBe(PERSON_COUNT);
});
