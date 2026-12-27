from academic_factories import make_year

from apps.academics.selectors import current_academic_year


def test_current_academic_year_is_per_school(school, other_school):
    assert current_academic_year(school) is None
    year = make_year(school); make_year(other_school)
    assert current_academic_year(school) == year
