import type { PersonSummary } from '../types';
import PeopleCard from './PeopleCard';
import '../../../styles/discovery.css';

export default function PeopleGrid({ people }: { people: PersonSummary[] }) {
  return (
    <ul className="people-grid" aria-label="Members">
      {people.map((person) => (
        <li key={person.userId}>
          <PeopleCard person={person} />
        </li>
      ))}
    </ul>
  );
}
