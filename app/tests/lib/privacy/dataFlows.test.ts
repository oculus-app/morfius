import { describe, expect, test } from "bun:test";
import {
  AGE_REQUIREMENT,
  COURSE_MATERIALS,
  DATA_FLOWS,
  NO_OCULUS_SERVER,
  WHEN_USED,
} from "@/lib/privacy/dataFlows";
import { CLOUD_PARSER_WARNING } from "@/lib/privacy/parserCopy";
import { VOYAGE_OPT_OUT_LABEL, VOYAGE_TRAINING_DISCLOSURE } from "@/lib/privacy/voyageCopy";

const flow = (service: RegExp) => {
  const found = DATA_FLOWS.find((f) => service.test(f.service));
  if (!found) throw new Error(`no flow for ${service}`);
  return found;
};

// The statements here were once broader than the code (a legal review found
// them); each test pins the exception the code has.
describe("what the acknowledgment claims", () => {
  test("says where classmates' names are replaced, and where they are not", () => {
    const agent = flow(/agent/i).what;
    expect(agent).toContain("Student 1");
    expect(agent).toMatch(/Ed threads .*and Canvas announcements/);
    expect(agent).toMatch(/PDFs, slides, other pages and lecture transcripts are not scrubbed/);
    expect(agent).toMatch(/a first name on its own, or a name the course does not list, can remain/);
  });

  test("does not say the library stays on this computer, or that everything is opt-in", () => {
    expect(NO_OCULUS_SERVER).not.toMatch(/stays on this computer/i);
    expect(NO_OCULUS_SERVER).toMatch(/parts of it are sent/);
    expect(WHEN_USED).toMatch(/every sync/);
    expect(WHEN_USED).not.toMatch(/only when you turn it on/i);
  });

  test("the university row is not an opt-in extra, and says what 'named Oculus' covers", () => {
    const university = flow(/university/i);
    expect(university.when).toMatch(/not an extra you turn on/);
    expect(university.what).toMatch(/Requests Morfius makes itself/);
  });

  test("cloud parsing and Voyage send nothing until the student chooses or confirms", () => {
    expect(flow(/MinerU/).when).toMatch(/nothing is parsed or sent/);
    expect(flow(/MinerU/).what).toMatch(/file name/);
    expect(flow(/Voyage/).when).toMatch(/confirm that you have opted out/);
    expect(flow(/Voyage/).what).toMatch(/perpetual, irrevocable licence/);
  });

  test("the parser and Voyage warnings say what the review found", () => {
    expect(CLOUD_PARSER_WARNING).toMatch(/PRC/);
    expect(CLOUD_PARSER_WARNING).toMatch(/file name/);
    expect(VOYAGE_TRAINING_DISCLOSURE).toMatch(/train its models/);
    expect(VOYAGE_TRAINING_DISCLOSURE).toMatch(/payment method/);
    expect(VOYAGE_OPT_OUT_LABEL).toMatch(/opted out/);
  });

  test("states the course-materials responsibility and the age requirement", () => {
    expect(COURSE_MATERIALS).toMatch(/forbid uploading course materials to AI services/);
    expect(COURSE_MATERIALS).toMatch(/your responsibility/);
    expect(AGE_REQUIREMENT).toMatch(/18 or older/);
  });
});
