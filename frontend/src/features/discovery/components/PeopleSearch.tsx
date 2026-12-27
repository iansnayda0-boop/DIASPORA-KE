import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import '../../../styles/discovery.css';

interface Props {
  initialValue?: string;
  onSearch: (term: string) => void;
}

/** A form, not a live filter, so one request is sent when the member asks. */
export default function PeopleSearch({ initialValue = '', onSearch }: Props) {
  const [term, setTerm] = useState(initialValue);

  useEffect(() => {
    setTerm(initialValue);
  }, [initialValue]);

  return (
    <form
      className="people-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(term.trim());
      }}
    >
      <label className="visually-hidden" htmlFor="people-search-input">
        Search members by name, username, city or occupation
      </label>
      <Search size={17} aria-hidden="true" className="people-search-icon" />
      <input
        id="people-search-input"
        className="input people-search-input"
        type="search"
        value={term}
        maxLength={80}
        placeholder="Search by name, username, city or occupation"
        onChange={(event) => setTerm(event.target.value)}
      />
      <button type="submit" className="btn btn-primary">
        Search
      </button>
    </form>
  );
}
